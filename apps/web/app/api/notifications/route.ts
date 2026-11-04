import { sendNotifications } from "@/lib/notifications";
import {
  requireStaff,
  checkOrigin,
  errorResponse,
  HttpError,
} from "@/lib/security";
import { validCronAuthorization } from "@/lib/cron-auth";
export const maxDuration = 180;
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
    if (
      !validCronAuthorization(
        request.headers.get("authorization"),
        process.env.CRON_SECRET,
      )
    )
      throw new HttpError("Unauthorized", 401);
    return Response.json(await sendNotifications(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
