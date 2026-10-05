import "server-only";
import { cookies } from "next/headers";
import { HttpError } from "./security";
import { siteOrigin } from "./config";

const cookieName = "saffron_customer_session";

export type CustomerIdentity = {
  id: string;
  email: string;
  name: string;
  phone: string;
};

type AuthUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  user_metadata?: { full_name?: string; phone?: string };
};

async function authRequest<T>(
  path: string,
  body?: unknown,
  accessToken?: string,
  method?: "GET" | "POST" | "PUT",
): Promise<T> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key)
    throw new HttpError("Customer accounts are not configured.", 503);
  const response = await fetch(`${url.replace(/\/$/, "")}${path}`, {
    method: method || (body === undefined ? "GET" : "POST"),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    console.error("Customer authentication request failed", {
      status: response.status,
    });
    if (response.status === 400 || response.status === 422)
      throw new HttpError("Check your account details and try again.", 400);
    if (response.status === 401)
      throw new HttpError(
        "Your sign-in link or session is invalid or expired.",
        401,
      );
    throw new HttpError(
      "Customer accounts are temporarily unavailable. Please try again.",
      503,
    );
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function identityFromUser(user: AuthUser): CustomerIdentity {
  if (!user.email || !user.email_confirmed_at)
    throw new HttpError("Confirm your email address before signing in.", 403);
  return {
    id: user.id,
    email: user.email,
    name: user.user_metadata?.full_name || "",
    phone: user.user_metadata?.phone || "",
  };
}

export async function verifyCustomerToken(token: string) {
  if (!token || token.length > 4096)
    throw new HttpError("Your sign-in link is invalid.", 400);
  const user = await authRequest<AuthUser>("/auth/v1/user", undefined, token);
  const identity = identityFromUser(user);
  return { token, identity };
}

export async function setCustomerSession(token: string, expiresIn = 3600) {
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.min(Math.max(Number(expiresIn) || 3600, 1), 3600),
  });
}

export async function clearCustomerSession() {
  (await cookies()).delete(cookieName);
}

export async function getCustomerIdentity(): Promise<CustomerIdentity | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  try {
    const { identity } = await verifyCustomerToken(token);
    return identity;
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      await clearCustomerSession();
      return null;
    }
    throw error;
  }
}

export async function getCustomerSessionToken() {
  return (await cookies()).get(cookieName)?.value || null;
}

export async function customerAuthRequest<T>(path: string, body: unknown) {
  return authRequest<T>(path, body);
}

export async function changeCustomerPassword(
  currentPassword: string,
  newPassword: string,
) {
  const identity = await getCustomerIdentity();
  const token = await getCustomerSessionToken();
  if (!identity || !token)
    throw new HttpError("Sign in again to change your password.", 401);
  const session = await authRequest<{
    access_token: string;
    expires_in: number;
    user: AuthUser;
  }>("/auth/v1/token?grant_type=password", {
    email: identity.email,
    password: currentPassword,
  });
  if (session.user.id !== identity.id)
    throw new HttpError("Unable to verify your current password.", 401);
  await authRequest(
    "/auth/v1/user",
    { password: newPassword },
    session.access_token,
    "PUT",
  );
  await setCustomerSession(session.access_token, session.expires_in);
}

export async function resetCustomerPassword(newPassword: string) {
  const identity = await getCustomerIdentity();
  const token = await getCustomerSessionToken();
  if (!identity || !token)
    throw new HttpError("Your reset link has expired. Request a new one.", 401);
  await authRequest("/auth/v1/user", { password: newPassword }, token, "PUT");
}

export async function updateCustomerProfile(input: {
  name: string;
  phone: string;
  email: string;
}) {
  const identity = await getCustomerIdentity();
  const token = await getCustomerSessionToken();
  if (!identity || !token)
    throw new HttpError("Sign in again to update your profile.", 401);
  const profile = await authRequest<AuthUser>(
    `/auth/v1/user?redirect_to=${encodeURIComponent(`${siteOrigin()}/account/confirm`)}`,
    {
      email: input.email === identity.email ? undefined : input.email,
      data: { full_name: input.name, phone: input.phone },
    },
    token,
    "PUT",
  );
  return {
    identity: {
      ...identity,
      name: profile.user_metadata?.full_name || input.name,
      phone: profile.user_metadata?.phone || input.phone,
    },
    emailChangePending: input.email !== identity.email,
  };
}
