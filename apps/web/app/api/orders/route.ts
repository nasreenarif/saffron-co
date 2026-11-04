export const maxDuration = 60;
import { createOrder } from "@/lib/store";
import { customerUser } from "@/lib/customer-accounts";
import { after } from "next/server";
import { sendNotifications } from "@/lib/notifications";
import {
  checkOrigin,
  readJson,
  errorResponse,
  rateLimit,
} from "@/lib/security";
export async function POST(request: Request) {
  const notificationDeadline = Date.now() + 45000;
  try {
    checkOrigin(request);
    await rateLimit(request, "checkout", 20);
    const input = await readJson(request, 16000);
    const user = await customerUser();
    const order = await createOrder({
      ...input,
      customerId: user?.id,
      customer: user
        ? { ...input.customer, email: user.email }
        : input.customer,
    });
    after(async () => {
      await sendNotifications(notificationDeadline).catch(() =>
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
