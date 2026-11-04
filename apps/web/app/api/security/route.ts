import {
  accountSecurity,
  getRemoteSession,
  remoteStatus,
  type AuthScope,
} from "@/lib/remote-auth";
import { isLocal } from "@/lib/config";
import {
  checkOrigin,
  errorResponse,
  HttpError,
  rateLimit,
  readJson,
} from "@/lib/security";
const options = { headers: { "Cache-Control": "no-store" } };
function scopeOf(value: unknown): AuthScope {
  if (value === "staff" || value === "customer") return value;
  throw new HttpError("Choose a valid account type.", 400);
}
export async function GET(request: Request) {
  try {
    if (isLocal()) return Response.json({ local: true }, options);
    const scope = scopeOf(new URL(request.url).searchParams.get("scope"));
    const session = await getRemoteSession(scope);
    if (!session) throw new HttpError("Please sign in again.", 401);
    return Response.json(remoteStatus(session), options);
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request, true);
    await rateLimit(request, "account-security", 12);
    if (isLocal())
      throw new HttpError(
        "Email verification and two-factor authentication become available when online accounts are connected.",
        503,
      );
    const body = await readJson(request, 12000);
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new HttpError("Enter valid account details.", 400);
    return Response.json(
      await accountSecurity(scopeOf(body.scope), body),
      options,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
