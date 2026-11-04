import "server-only";
import { rpc, supabase } from "./supabase";
import { siteOrigin, isLocal } from "./config";
import { createHmac } from "node:crypto";
import { deliverOrderEmail, type EmailOrder } from "./order-email";
export async function sendNotifications() {
  if (isLocal())
    return {
      sent: 0,
      failed: 0,
      message: "Email delivery is disabled in development.",
    };
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM)
    throw new Error("Configure the email service first.");
  const jobs = await rpc<{ id: string; order_id: string; event: string }[]>(
    "claim_notifications",
    {},
  );
  let sent = 0,
    failed = 0;
  for (const job of jobs) {
    try {
      const rows = await supabase<
        (EmailOrder & {
          idempotency_key: string;
        })[]
      >(
        `/rest/v1/orders?id=eq.${job.order_id}&select=reference,idempotency_key,delivery,subtotal_minor,shipping_minor,total_minor,carrier,tracking_number,order_items(product_name,quantity,unit_price_minor)`,
      );
      const order = rows[0];
      if (!order) throw new Error("Order missing.");
      const key = createHmac("sha256", process.env.ORDER_TRACKING_SECRET!)
        .update(order.idempotency_key)
        .digest("hex");
      const link = `${siteOrigin()}/track#${order.reference}:${key}`;
      await deliverOrderEmail(
        { apiKey: process.env.RESEND_API_KEY, from: process.env.EMAIL_FROM },
        { id: job.id, event: job.event, order, trackingUrl: link },
      );
      await supabase(`/rest/v1/notification_jobs?id=eq.${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "sent", locked_until: null }),
      });
      sent++;
    } catch {
      failed++;
      await supabase(`/rest/v1/notification_jobs?id=eq.${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "failed", locked_until: null }),
      }).catch(() => {});
    }
  }
  return { sent, failed };
}
