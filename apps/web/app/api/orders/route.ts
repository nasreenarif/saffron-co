import { createOrder } from "@/lib/store";
import { after } from "next/server";
import { sendNotifications } from "@/lib/notifications";
import { getCustomerIdentity } from "@/lib/customer-auth";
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
    const body = await readJson(request, 16000);
    if (!body || typeof body !== "object")
      throw new Error("Enter your delivery details.");
    const input = body as Parameters<typeof createOrder>[0];
    const identity = await getCustomerIdentity();
    if (identity) {
      const customer =
        input.customer &&
        typeof input.customer === "object" &&
        !Array.isArray(input.customer)
          ? (input.customer as Record<string, unknown>)
          : {};
      input.customer = {
        ...customer,
        email: identity.email,
      };
      input.customerId = identity.id;
    } else {
      input.customerId = undefined;
    }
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
