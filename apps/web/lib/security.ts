import "server-only";
import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { isLocal, siteOrigin, hasDatabase } from "./config";
import { rpc, supabase } from "./supabase";
import { allowedRequestOrigin } from "./request-origin";
import { localStaff, StaffAuthError } from "./local-staff";
export class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function requireStaff() {
  const token = (await cookies()).get("saffron_session")?.value;
  if (!token) throw new HttpError("Please sign in to your staff account.", 401);
  if (isLocal()) {
    const id = await localStaff.sessionUser(token);
    if (!id)
      throw new HttpError(
        "Your session has expired. Please sign in again.",
        401,
      );
    return id;
  }
  let user: { id: string };
  try {
    user = await supabase("/auth/v1/user", {}, token);
  } catch {
    throw new HttpError("Your session has expired. Please sign in again.", 401);
  }
  const staff = await supabase<{ user_id: string }[]>(
    `/rest/v1/staff?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`,
  );
  if (!staff.length) throw new HttpError("Staff access is required.", 403);
  return user.id;
}
export function checkOrigin(request: Request, required = false) {
  const origin = request.headers.get("origin");
  if (
    !allowedRequestOrigin(origin, siteOrigin(), {
      required,
      localDevelopment: isLocal(),
    })
  )
    throw new HttpError("This request origin is not allowed.", 403);
}
export async function readJson(request: Request, max = 24000) {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError("A request body is required.", 400);
  let total = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel();
      throw new HttpError("Request is too large.", 413);
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError("Enter valid request data.", 400);
  }
}
const limits = new Map<string, { count: number; until: number }>();
export async function rateLimit(request: Request, scope: string, max = 20) {
  const ip =
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  const key = createHash("sha256").update(`${scope}:${ip}`).digest("hex");
  if (!isLocal() && hasDatabase()) {
    if (
      !(await rpc<boolean>("consume_rate_limit", { p_key: key, p_limit: max }))
    )
      throw new HttpError(
        "Too many attempts. Please try again in a few minutes.",
        429,
      );
    return;
  }
  const now = Date.now();
  for (const [k, v] of limits) if (v.until < now) limits.delete(k);
  const entry = limits.get(key) || { count: 0, until: now + 600000 };
  entry.count++;
  limits.set(key, entry);
  if (entry.count > max)
    throw new HttpError(
      "Too many attempts. Please try again in a few minutes.",
      429,
    );
}
export function errorResponse(error: unknown) {
  return Response.json(
    {
      error:
        error instanceof Error
          ? error.message
          : "Unable to complete the request.",
    },
    {
      status:
        error instanceof HttpError || error instanceof StaffAuthError
          ? error.status
          : 400,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
