import "server-only";
import { rpc, supabase } from "./supabase";
import { siteOrigin, isLocal } from "./config";
import { createHmac } from "node:crypto";
import { money } from "@saffron/core";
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
        {
          reference: string;
          idempotency_key: string;
          delivery: { email: string };
          total_minor: number;
          carrier: string;
          tracking_number: string;
        }[]
      >(
        `/rest/v1/orders?id=eq.${job.order_id}&select=reference,idempotency_key,delivery,total_minor,carrier,tracking_number`,
      );
      const order = rows[0];
      if (!order) throw new Error("Order missing.");
      const key = createHmac("sha256", process.env.ORDER_TRACKING_SECRET!)
        .update(order.idempotency_key)
        .digest("hex");
      const link = `${siteOrigin()}/track#${order.reference}:${key}`;
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(12000),
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          "Idempotency-Key": job.id,
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM,
          to: [order.delivery.email],
          subject: `Saffron Co. · ${order.reference} · ${job.event}`,
          text: `Your order ${order.reference}: ${job.event}.\nOrder total: ${money(order.total_minor)}. Payment method: cash on delivery.\n${job.event === "dispatched" ? `Courier: ${order.carrier}\nTracking number: ${order.tracking_number}\n` : ""}\nView your order securely: ${link}\n\nThank you for choosing Saffron Co.`,
        }),
      });
      if (!response.ok) throw new Error("Email service unavailable.");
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
