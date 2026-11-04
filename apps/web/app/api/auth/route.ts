import { cookies } from "next/headers";
import {
  checkOrigin,
  errorResponse,
  readJson,
  rateLimit,
  requireStaff,
  HttpError,
} from "@/lib/security";
import { isLocal, hasDatabase } from "@/lib/config";
import { supabase } from "@/lib/supabase";
import { localStaff } from "@/lib/local-staff";
export async function GET() {
  try {
    return Response.json(
      { user: await requireStaff(), local: isLocal() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request, true);
    await rateLimit(request, "login", 8);
    const body = await readJson(request, 3000);
    if (
      !body ||
      typeof body.email !== "string" ||
      typeof body.password !== "string" ||
      body.email.length > 254 ||
      !body.password.length ||
      body.password.length > 128
    )
      throw new HttpError("Enter your email and password.", 400);
    if (isLocal()) {
      const token = await localStaff.signIn(body.email, body.password);
      (await cookies()).set("saffron_session", token, {
        httpOnly: true,
        secure: false,
        sameSite: "strict",
        path: "/",
        maxAge: 3600,
      });
      return Response.json(
        { ok: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (!hasDatabase())
      throw new HttpError(
        "Staff sign-in is temporarily unavailable. Please contact the store owner.",
        503,
      );
    const response = await fetch(
      `${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: {
          apikey: process.env.SUPABASE_ANON_KEY || "",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: body.email, password: body.password }),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok)
      throw new HttpError(
        "Unable to sign in. Check your details and try again.",
        401,
      );
    const session = await response.json();
    const staff = await supabase<{ user_id: string }[]>(
      `/rest/v1/staff?user_id=eq.${encodeURIComponent(session.user.id)}&select=user_id`,
    );
    if (!staff.length) throw new HttpError("Staff access is required.", 403);
    (await cookies()).set("saffron_session", session.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: Math.min(session.expires_in || 3600, 3600),
    });
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function DELETE(request: Request) {
  try {
    checkOrigin(request, true);
    const jar = await cookies();
    const token = jar.get("saffron_session")?.value;
    if (token) {
      if (isLocal()) await localStaff.signOut(token);
      else await supabase("/auth/v1/logout", { method: "POST" }, token);
    }
    jar.delete("saffron_session");
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
