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
    if (typeof body.email !== "string" || typeof body.password !== "string")
      throw new HttpError("Enter your email and password.", 400);
    if (!hasDatabase())
      throw new HttpError(
        isLocal()
          ? "Staff sign-in is not configured yet. The local development dashboard is available at /admin."
          : "Staff sign-in is temporarily unavailable. Please contact the store owner.",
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
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function DELETE(request: Request) {
  try {
    checkOrigin(request, true);
    const jar = await cookies();
    const token = jar.get("saffron_session")?.value;
    jar.delete("saffron_session");
    if (token)
      await supabase("/auth/v1/logout", { method: "POST" }, token).catch(
        () => {},
      );
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
