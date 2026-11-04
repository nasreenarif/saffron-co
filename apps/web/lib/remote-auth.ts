import "server-only";
import { cookies } from "next/headers";
import { hasDatabase, isLocal, siteOrigin } from "./config";
import { supabase } from "./supabase";
import { HttpError } from "./http-error";

export type AuthScope = "customer" | "staff";
type Factor = {
  id: string;
  factor_type: string;
  status: string;
  friendly_name?: string;
};
type AuthUser = {
  id: string;
  email: string;
  email_confirmed_at?: string;
  user_metadata?: { name?: string };
  factors?: Factor[];
};
type TokenResult = {
  access_token: string;
  expires_in?: number;
  user?: AuthUser;
};
type Claims = {
  sub: string;
  session_id: string;
  exp: number;
  aal: string;
  amr?: { method: string; timestamp: number }[];
};
type AppSession = {
  session_id: string;
  user_id: string;
  expires_at: string;
  revoked_at: string | null;
  purpose: "normal" | "recovery";
  mfa_required: boolean;
};
export type RemoteSession = {
  token: string;
  user: AuthUser;
  claims: Claims;
  record: AppSession;
  scope: AuthScope;
  factors: Factor[];
  mfaRequired: boolean;
};
const cookieName = (scope: AuthScope) =>
  scope === "staff" ? "saffron_session" : "saffron_customer";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export async function authRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  if (!hasDatabase() || isLocal())
    throw new HttpError("Online account services are not connected yet.", 503);
  let response: Response;
  try {
    response = await fetch(
      `${process.env.SUPABASE_URL!.replace(/\/$/, "")}/auth/v1/${path}`,
      {
        ...options,
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
        headers: {
          apikey: process.env.SUPABASE_ANON_KEY!,
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...options.headers,
        },
      },
    );
  } catch {
    throw new HttpError(
      "Account services are temporarily unavailable. Please try again.",
      503,
    );
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = body.error_code || body.code;
    if (
      path === "user" &&
      options.method !== "PUT" &&
      [400, 401, 403].includes(response.status)
    )
      throw new HttpError(
        "Your session has expired. Please sign in again.",
        401,
      );
    if (response.status === 429 || code === "over_email_send_rate_limit")
      throw new HttpError(
        "Too many requests. Please wait a few minutes before trying again.",
        429,
      );
    if (code === "email_not_confirmed")
      throw new HttpError(
        "Verify your email before signing in. You can request a new verification code below.",
        403,
      );
    if (
      [
        "otp_expired",
        "otp_disabled",
        "mfa_verification_failed",
        "mfa_challenge_expired",
        "mfa_verification_rejected",
      ].includes(code)
    )
      throw new HttpError(
        "That code is invalid, expired or already used. Request a new code and try again.",
        400,
      );
    if (code === "email_address_not_authorized" || response.status >= 500)
      throw new HttpError(
        "Email or account services are temporarily unavailable. Please contact the store owner.",
        503,
      );
    throw new HttpError(
      path.startsWith("token")
        ? "Email or password is incorrect."
        : "Unable to complete this account request. Check your details or request a new code.",
      path.startsWith("token") || response.status === 401 ? 401 : 400,
    );
  }
  return body as T;
}
const post = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});
export function validEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw new HttpError("Enter a valid email address.", 400);
  return email;
}
export function validPassword(value: unknown) {
  if (typeof value !== "string" || value.length < 10 || value.length > 128)
    throw new HttpError("Use a password between 10 and 128 characters.", 400);
  return value;
}
// This is deliberately only a decoder. Call it AFTER Auth's /user endpoint
// has validated the SAME token; decoded browser input is never trusted alone.
function verifiedClaims(token: string, userId: string): Claims {
  try {
    const claims = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString(),
    );
    if (
      claims.sub !== userId ||
      !uuid.test(claims.session_id) ||
      !Number.isFinite(claims.exp) ||
      claims.exp * 1000 <= Date.now() ||
      !["aal1", "aal2"].includes(claims.aal)
    )
      throw new Error();
    return claims;
  } catch {
    throw new HttpError("Your session has expired. Please sign in again.", 401);
  }
}
async function identity(token: string) {
  const user = await authRequest<AuthUser>("user", {}, token);
  if (!user.email_confirmed_at)
    throw new HttpError("Verify your email before signing in.", 403);
  return { user, claims: verifiedClaims(token, user.id) };
}
async function staffRole(userId: string) {
  const rows = await supabase<{ user_id: string }[]>(
    `/rest/v1/staff?user_id=eq.${encodeURIComponent(userId)}&select=user_id`,
  );
  if (!rows.length) throw new HttpError("Staff access is required.", 403);
}
export function remoteStatus(session: RemoteSession) {
  return {
    local: false,
    mfaRequired: session.mfaRequired,
    needsEnrollment: !session.factors.length,
    recovery: session.record.purpose === "recovery",
    factors: session.factors.map(({ id, friendly_name }) => ({
      id,
      name: friendly_name || "Authenticator app",
    })),
  };
}
export async function getRemoteSession(
  scope: AuthScope,
  checkStaffRole = true,
): Promise<RemoteSession | null> {
  const token = (await cookies()).get(cookieName(scope))?.value;
  if (!token || !hasDatabase()) return null;
  let verified;
  try {
    verified = await identity(token);
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) return null;
    throw error;
  }
  const { user, claims } = verified;
  const rows = await supabase<AppSession[]>(
    `/rest/v1/app_sessions?session_id=eq.${claims.session_id}&user_id=eq.${user.id}&select=*`,
  );
  const record = rows[0];
  if (
    !record ||
    record.revoked_at ||
    Date.parse(record.expires_at) <= Date.now()
  )
    return null;
  if (scope === "staff" && checkStaffRole) await staffRole(user.id);
  const factors = (user.factors || []).filter(
    (factor) => factor.status === "verified" && factor.factor_type === "totp",
  );
  return {
    token,
    user,
    claims,
    record,
    scope,
    factors,
    mfaRequired:
      (scope === "staff" || factors.length > 0 || record.mfa_required) &&
      claims.aal !== "aal2",
  };
}
export function requireRemoteAccess(session: RemoteSession | null) {
  if (!session) throw new HttpError("Please sign in again.", 401);
  if (session.mfaRequired)
    throw new HttpError("Complete two-factor verification to continue.", 403);
  if (session.record.purpose === "recovery")
    throw new HttpError(
      "Finish resetting your password before continuing.",
      403,
    );
  return session;
}
async function saveSession(
  scope: AuthScope,
  result: TokenResult,
  purpose: AppSession["purpose"] = "normal",
  previous?: RemoteSession,
) {
  if (!result.access_token)
    throw new HttpError(
      "Unable to establish your session. Please sign in again.",
      401,
    );
  const { user, claims } = await identity(result.access_token);
  if (previous && previous.user.id !== user.id)
    throw new HttpError("Session identity did not match.", 401);
  if (scope === "staff") await staffRole(user.id);
  const record: AppSession = {
    session_id: claims.session_id,
    user_id: user.id,
    revoked_at: null,
    purpose,
    mfa_required:
      scope === "staff" ||
      (user.factors || []).some((factor) => factor.status === "verified"),
    expires_at: new Date(
      Math.min(
        claims.exp * 1000,
        previous
          ? Date.parse(previous.record.expires_at)
          : Date.now() + 3600000,
      ),
    ).toISOString(),
  };
  if (previous) {
    if (claims.session_id !== previous.claims.session_id)
      throw new HttpError("Session identity did not match.", 401);
    const changed = await supabase<AppSession[]>(
      `/rest/v1/app_sessions?session_id=eq.${claims.session_id}&revoked_at=is.null`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(record),
      },
    );
    if (!changed.length)
      throw new HttpError("Your session has ended. Please sign in again.", 401);
  } else {
    await supabase("/rest/v1/app_sessions", {
      method: "POST",
      body: JSON.stringify(record),
    });
  }
  (await cookies()).set(cookieName(scope), result.access_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: scope === "staff" ? "strict" : "lax",
    path: "/",
    maxAge: Math.max(
      0,
      Math.floor((Date.parse(record.expires_at) - Date.now()) / 1000),
    ),
  });
  const session = await getRemoteSession(scope);
  if (!session) throw new HttpError("Please sign in again.", 401);
  return session;
}
export async function remoteSignIn(
  scope: AuthScope,
  email: unknown,
  password: unknown,
) {
  const result = await authRequest<TokenResult>(
    "token?grant_type=password",
    post({ email: validEmail(email), password: validPassword(password) }),
  );
  return saveSession(scope, result);
}
export async function remoteSignUp(input: {
  email: unknown;
  password: unknown;
  name?: unknown;
}) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 2 || name.length > 80)
    throw new HttpError("Enter your full name.", 400);
  await authRequest(
    `signup?redirect_to=${encodeURIComponent(siteOrigin() + "/account/verify")}`,
    post({
      email: validEmail(input.email),
      password: validPassword(input.password),
      data: { name },
    }),
  );
  // Never sign a new account in without the explicit email-verification flow.
  return {
    verificationRequired: true,
    message:
      "Check your email and open the confirmation link. If an account already exists, sign in or reset your password.",
  };
}
export async function remoteSignOut(scope: AuthScope, all = false) {
  const session = await getRemoteSession(scope, false);
  if (session) {
    await supabase(
      `/rest/v1/app_sessions?${all ? `user_id=eq.${session.user.id}` : `session_id=eq.${session.claims.session_id}`}`,
      {
        method: "PATCH",
        body: JSON.stringify({ revoked_at: new Date().toISOString() }),
      },
    );
    // Application revocation is already durable; provider refresh-token cleanup
    // is best effort and cannot make a revoked application session usable.
    await authRequest(
      `logout?scope=${all ? "global" : "local"}`,
      { method: "POST" },
      session.token,
    ).catch(() => {});
  }
  (await cookies()).delete(cookieName(scope));
}
export async function accountSecurity(
  scope: AuthScope,
  input: Record<string, unknown>,
) {
  const action = input.action;
  if (action === "confirm_email_link" || action === "recovery_email_link") {
    const token =
      typeof input.accessToken === "string" ? input.accessToken : "";
    if (!token || token.length > 8000)
      throw new HttpError("Open a valid link from your email.", 400);
    const checked = await identity(token);
    if (!checked.claims.amr?.some((claim) => claim.method === "otp"))
      throw new HttpError(
        "This is not an email verification session. Request a new email link.",
        403,
      );
    if (action === "confirm_email_link") {
      await authRequest("logout?scope=local", { method: "POST" }, token).catch(
        () => {},
      );
      return { verified: true };
    }
    // Every imported email-link session is recovery-only; the browser cannot
    // turn a password-reset link into an unrestricted account session.
    return remoteStatus(
      await saveSession(scope, { access_token: token }, "recovery"),
    );
  }
  if (action === "resend_signup" || action === "send_reset") {
    const email = validEmail(input.email);
    const redirect =
      siteOrigin() +
      (action === "send_reset"
        ? `/account/recover?scope=${scope}`
        : "/account/verify");
    const endpoint =
      (action === "send_reset" ? "recover" : "resend") +
      "?redirect_to=" +
      encodeURIComponent(redirect);
    await authRequest(
      endpoint,
      post({
        email,
        ...(action === "resend_signup" ? { type: "signup" } : {}),
      }),
    );
    return {
      message:
        "If this email is eligible, a new email has been sent. Check your inbox and spam folder.",
    };
  }
  if (action === "verify_email" || action === "verify_reset") {
    const code = typeof input.code === "string" ? input.code.trim() : "";
    if (!/^\d{6,10}$/.test(code))
      throw new HttpError("Enter the verification code from your email.", 400);
    const result = await authRequest<TokenResult>(
      "verify",
      post({
        email: validEmail(input.email),
        token: code,
        type: action === "verify_reset" ? "recovery" : "signup",
      }),
    );
    const session = await saveSession(
      scope,
      result,
      action === "verify_reset" ? "recovery" : "normal",
    );
    return remoteStatus(session);
  }
  const session = await getRemoteSession(scope);
  if (!session) throw new HttpError("Please sign in again.", 401);
  if (action === "enroll") {
    if (session.factors.length && session.claims.aal !== "aal2")
      throw new HttpError(
        "Verify your existing authenticator before adding another.",
        403,
      );
    for (const pending of (session.user.factors || []).filter(
      (f) => f.factor_type === "totp" && f.status === "unverified",
    )) {
      await authRequest(
        `factors/${pending.id}`,
        { method: "DELETE" },
        session.token,
      );
    }
    const factor = await authRequest<{
      id: string;
      totp: { qr_code: string; secret: string };
    }>(
      "factors",
      post({
        factor_type: "totp",
        friendly_name: "Saffron Co. " + Date.now(),
        issuer: "Saffron Co.",
      }),
      session.token,
    );
    return {
      id: factor.id,
      qrCode: factor.totp.qr_code,
      secret: factor.totp.secret,
    };
  }
  const factorId = typeof input.factorId === "string" ? input.factorId : "";
  if (
    ["verify_mfa", "unenroll", "cancel_enrollment"].includes(String(action))
  ) {
    if (
      !uuid.test(factorId) ||
      !(session.user.factors || []).some(
        (factor) => factor.id === factorId && factor.factor_type === "totp",
      )
    )
      throw new HttpError("Choose an authenticator on your account.", 400);
  }
  if (action === "verify_mfa") {
    const code = typeof input.code === "string" ? input.code.trim() : "";
    if (!/^\d{6}$/.test(code))
      throw new HttpError(
        "Enter the six-digit code from your authenticator app.",
        400,
      );
    const challenge = await authRequest<{ id: string }>(
      `factors/${factorId}/challenge`,
      post({}),
      session.token,
    );
    const result = await authRequest<TokenResult>(
      `factors/${factorId}/verify`,
      post({ challenge_id: challenge.id, code }),
      session.token,
    );
    const updated = await saveSession(
      scope,
      result,
      session.record.purpose,
      session,
    );
    if (updated.claims.aal !== "aal2")
      throw new HttpError("Two-factor verification was not completed.", 403);
    await supabase(`/rest/v1/app_sessions?user_id=eq.${session.user.id}`, {
      method: "PATCH",
      body: JSON.stringify({ mfa_required: true }),
    });
    return remoteStatus(updated);
  }
  if (action === "unenroll" || action === "cancel_enrollment") {
    const factor = session.user.factors!.find(
      (factor) => factor.id === factorId,
    )!;
    if (action === "cancel_enrollment" && factor.status === "verified")
      throw new HttpError("Verified authenticators cannot be cancelled.", 403);
    if (action === "unenroll") {
      if (session.claims.aal !== "aal2")
        throw new HttpError("Verify an authenticator before removing it.", 403);
      if (scope === "staff" && session.factors.length <= 1)
        throw new HttpError(
          "Administrators must keep at least one verified authenticator.",
          403,
        );
      const staff = await supabase<{ user_id: string }[]>(
        `/rest/v1/staff?user_id=eq.${session.user.id}&select=user_id`,
      );
      if (staff.length && session.factors.length <= 1)
        throw new HttpError(
          "Administrators must keep at least one verified authenticator.",
          403,
        );
    }
    await authRequest(
      `factors/${factorId}`,
      { method: "DELETE" },
      session.token,
    );
    if (action === "unenroll" && session.factors.length === 1)
      await supabase(`/rest/v1/app_sessions?user_id=eq.${session.user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ mfa_required: false }),
      });
    return { ok: true };
  }
  if (action === "update_password") {
    if (session.record.purpose !== "recovery")
      throw new HttpError("Verify a password-reset code first.", 403);
    if (session.mfaRequired)
      throw new HttpError(
        "Complete two-factor verification before changing your password.",
        403,
      );
    await authRequest(
      "user",
      {
        method: "PUT",
        body: JSON.stringify({ password: validPassword(input.password) }),
      },
      session.token,
    );
    await supabase(`/rest/v1/app_sessions?user_id=eq.${session.user.id}`, {
      method: "PATCH",
      body: JSON.stringify({ revoked_at: new Date().toISOString() }),
    });
    await authRequest(
      "logout?scope=global",
      { method: "POST" },
      session.token,
    ).catch(() => {});
    (await cookies()).delete(cookieName(scope));
    return {
      message: "Password updated. Sign in again with your new password.",
    };
  }
  throw new HttpError("Unknown account request.", 400);
}
