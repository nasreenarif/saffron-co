import { cookies } from "next/headers";
import {
  checkOrigin,
  errorResponse,
  readJson,
  rateLimit,
  requireStaff,
  HttpError,
} from "@/lib/security";
import { isLocal } from "@/lib/config";
import { localStaff } from "@/lib/local-staff";
import {
  getRemoteSession,
  remoteSignIn,
  remoteSignOut,
  remoteStatus,
} from "@/lib/remote-auth";
export async function GET() {
  try {
    if (!isLocal()) {
      const session = await getRemoteSession("staff");
      if (!session)
        throw new HttpError("Please sign in to your staff account.", 401);
      return Response.json(
        { user: session.user.id, ...remoteStatus(session) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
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
    const session = await remoteSignIn("staff", body.email, body.password);
    return Response.json(
      { ok: true, ...remoteStatus(session) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function DELETE(request: Request) {
  try {
    checkOrigin(request, true);
    if (!isLocal()) {
      await remoteSignOut("staff");
      return Response.json(
        { ok: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const jar = await cookies();
    const token = jar.get("saffron_session")?.value;
    if (token) {
      await localStaff.signOut(token);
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
