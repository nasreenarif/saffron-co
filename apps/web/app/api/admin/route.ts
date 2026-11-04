import {
  dashboard,
  updateProduct,
  updateOrder,
  updateSettings,
} from "@/lib/store";
import { after } from "next/server";
import { sendNotifications } from "@/lib/notifications";
import {
  requireStaff,
  checkOrigin,
  readJson,
  errorResponse,
  rateLimit,
} from "@/lib/security";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await requireStaff();
    return Response.json(await dashboard(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PATCH(request: Request) {
  try {
    checkOrigin(request, true);
    const actor = await requireStaff();
    await rateLimit(request, "admin", 120);
    const input = await readJson(request, 70000);
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new Error("Enter a valid admin update.");
    let result;
    if (input.type === "product") result = await updateProduct(input, actor);
    else if (input.type === "order") {
      result = await updateOrder(input, actor);
      after(async () => {
        await sendNotifications().catch(() =>
          console.error("Notification delivery deferred."),
        );
      });
    } else if (input.type === "settings")
      result = await updateSettings(input.settings, actor);
    else throw new Error("Unknown update.");
    return Response.json(result ?? { ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
