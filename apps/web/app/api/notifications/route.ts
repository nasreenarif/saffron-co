import { sendNotifications } from "@/lib/notifications";
import {
  requireStaff,
  checkOrigin,
  errorResponse,
  HttpError,
} from "@/lib/security";
import { timingSafeEqual } from "node:crypto";
export async function POST(request: Request) {
  try {
    checkOrigin(request, true);
    await requireStaff();
    return Response.json(await sendNotifications());
  } catch (e) {
    return errorResponse(e);
  }
}
export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET;
    const actual = request.headers.get("authorization") || "";
    if (
      !expected ||
      actual.length !== expected.length + 7 ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from("Bearer " + expected))
    )
      throw new HttpError("Unauthorized", 401);
    return Response.json(await sendNotifications(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
