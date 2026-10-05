import {
  clearCustomerSession,
  changeCustomerPassword,
  customerAuthRequest,
  getCustomerIdentity,
  getCustomerSessionToken,
  identityFromUser,
  resetCustomerPassword,
  setCustomerSession,
  updateCustomerProfile,
  verifyCustomerToken,
} from "@/lib/customer-auth";
import { supabase } from "@/lib/supabase";
import { siteOrigin } from "@/lib/config";
import {
  checkOrigin,
  errorResponse,
  HttpError,
  rateLimit,
  readJson,
} from "@/lib/security";

type AuthSession = {
  access_token: string;
  expires_in: number;
  user: {
    id: string;
    email?: string;
    email_confirmed_at?: string | null;
    user_metadata?: { full_name?: string; phone?: string };
  };
};

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const identity = await getCustomerIdentity();
    if (!identity)
      return Response.json(
        { user: null },
        { headers: { "Cache-Control": "no-store" } },
      );
    const rows = await supabase<
      {
        reference: string;
        status: string;
        total_minor: number;
        created_at: string;
      }[]
    >(
      `/rest/v1/orders?customer_id=eq.${encodeURIComponent(identity.id)}&select=reference,status,total_minor,created_at&order=created_at.desc&limit=100`,
    );
    return Response.json(
      {
        user: identity,
        orders: rows.map((order) => ({
          reference: order.reference,
          status: order.status,
          total: order.total_minor,
          createdAt: order.created_at,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request, true);
    const body = await readJson(request, 5000);
    if (!body || typeof body !== "object")
      throw new HttpError("Enter your account details.", 400);
    await rateLimit(request, "customer-auth", body.action === "login" ? 8 : 30);

    if (body.action === "signup") {
      if (
        typeof body.name !== "string" ||
        body.name.trim().length < 2 ||
        body.name.trim().length > 80 ||
        typeof body.email !== "string" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) ||
        body.email.length > 254 ||
        typeof body.phone !== "string" ||
        !/^(\+92|0)3\d{9}$/.test(body.phone.replace(/[\s()-]/g, "")) ||
        typeof body.password !== "string" ||
        body.password.length < 12 ||
        body.password.length > 256
      )
        throw new HttpError(
          "Enter a valid name, email, Pakistani mobile number and password of at least 12 characters.",
          400,
        );
      await customerAuthRequest(
        `/auth/v1/signup?redirect_to=${encodeURIComponent(`${siteOrigin()}/account/confirm`)}`,
        {
          email: body.email.trim().toLowerCase(),
          password: body.password,
          data: {
            full_name: body.name.trim(),
            phone: body.phone.replace(/[\s()-]/g, ""),
          },
        },
      );
      return Response.json(
        { confirmationRequired: true },
        { status: 202, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (body.action === "login") {
      if (
        typeof body.email !== "string" ||
        typeof body.password !== "string" ||
        body.email.length > 254 ||
        body.password.length > 256
      )
        throw new HttpError("Enter your email and password.", 400);
      const session = await customerAuthRequest<AuthSession>(
        "/auth/v1/token?grant_type=password",
        { email: body.email.trim().toLowerCase(), password: body.password },
      );
      const identity = identityFromUser(session.user);
      await setCustomerSession(session.access_token, session.expires_in);
      return Response.json(
        { user: identity },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (body.action === "recover") {
      if (
        typeof body.email !== "string" ||
        body.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)
      )
        throw new HttpError("Enter a valid email address.", 400);
      try {
        await customerAuthRequest(
          `/auth/v1/recover?redirect_to=${encodeURIComponent(`${siteOrigin()}/account/reset-password`)}`,
          { email: body.email.trim().toLowerCase() },
        );
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 400) throw error;
      }
      return Response.json(
        {
          ok: true,
          message:
            "If an account exists for that email, password reset instructions will be sent.",
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (body.action === "verify") {
      if (
        typeof body.tokenHash !== "string" ||
        body.tokenHash.length > 512 ||
        !["signup", "email", "email_change", "recovery"].includes(body.type)
      )
        throw new HttpError("Your confirmation link is invalid.", 400);
      const session = await customerAuthRequest<AuthSession>(
        "/auth/v1/verify",
        { token_hash: body.tokenHash, type: body.type },
      );
      const identity = identityFromUser(session.user);
      await setCustomerSession(session.access_token, session.expires_in);
      return Response.json(
        { user: identity },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (body.action === "change-password") {
      if (
        typeof body.currentPassword !== "string" ||
        body.currentPassword.length < 1 ||
        body.currentPassword.length > 256 ||
        typeof body.password !== "string" ||
        body.password.length < 12 ||
        body.password.length > 256
      )
        throw new HttpError(
          "Enter your current password and a new password of at least 12 characters.",
          400,
        );
      await changeCustomerPassword(body.currentPassword, body.password);
      return Response.json(
        { ok: true, message: "Your password has been changed." },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (body.action === "update-profile") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const phone =
        typeof body.phone === "string"
          ? body.phone.replace(/[\s()-]/g, "")
          : "";
      const email =
        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (
        name.length < 2 ||
        name.length > 80 ||
        !/^(\+92|0)3\d{9}$/.test(phone) ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      )
        throw new HttpError(
          "Enter a valid name, email address and Pakistani mobile number.",
          400,
        );
      const result = await updateCustomerProfile({ name, phone, email });
      return Response.json(
        {
          user: result.identity,
          emailChangePending: result.emailChangePending,
          message: result.emailChangePending
            ? "Profile saved. Confirm the verification email sent to your new address before it becomes the account email."
            : "Your profile has been updated.",
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (body.action === "reset-password") {
      if (
        typeof body.password !== "string" ||
        body.password.length < 12 ||
        body.password.length > 256
      )
        throw new HttpError(
          "Enter a new password of at least 12 characters.",
          400,
        );
      await resetCustomerPassword(body.password);
      return Response.json(
        { ok: true, message: "Your password has been reset." },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (body.action === "session") {
      if (typeof body.accessToken !== "string")
        throw new HttpError("Your confirmation link is invalid.", 400);
      const { token, identity } = await verifyCustomerToken(body.accessToken);
      await setCustomerSession(token);
      return Response.json(
        { user: identity },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    throw new HttpError("Choose a valid account action.", 400);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    checkOrigin(request, true);
    const token = await getCustomerSessionToken();
    await clearCustomerSession();
    if (token) {
      const url = process.env.SUPABASE_URL;
      const key = process.env.SUPABASE_ANON_KEY;
      if (url && key) {
        const response = await fetch(
          `${url.replace(/\/$/, "")}/auth/v1/logout?scope=local`,
          {
            method: "POST",
            cache: "no-store",
            signal: AbortSignal.timeout(10000),
            headers: {
              apikey: key,
              Authorization: `Bearer ${token}`,
            },
          },
        );
        if (!response.ok)
          console.error("Customer sign-out revocation failed", {
            status: response.status,
          });
      }
    }
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
