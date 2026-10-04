import { createOrder } from "@/lib/store";
import { after } from "next/server";
import { sendNotifications } from "@/lib/notifications";
import {
  checkOrigin,
  readJson,
  errorResponse,
  rateLimit,
} from "@/lib/security";
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    await rateLimit(request, "checkout", 20);
    const input = await readJson(request, 16000);
    const order = await createOrder(input);
    after(async () => {
      await sendNotifications().catch(() =>
        console.error("Notification delivery deferred."),
      );
    });
    return Response.json(order, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
