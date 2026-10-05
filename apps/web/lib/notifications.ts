import "server-only";
import { createHmac } from "node:crypto";
import { rpc, supabase } from "./supabase";
import { siteOrigin, isLocal } from "./config";
import { money } from "@saffron/core";

type NotificationJob = {
  id: string;
  order_id: string;
  event: string;
  email_sent_at: string | null;
  whatsapp_sent_at: string | null;
};

type NotificationOrder = {
  id: string;
  reference: string;
  idempotency_key: string;
  delivery: { email: string; phone: string; whatsappUpdates?: boolean };
  total_minor: number;
  carrier: string;
  tracking_number: string;
};

const eventLabel: Record<string, string> = {
  confirmation: "placed",
  confirmed: "approved",
  dispatched: "dispatched",
  delivered: "delivered",
  cancelled: "cancelled",
};

async function sendEmail(job: NotificationJob, order: NotificationOrder) {
  const trackingSecret = process.env.ORDER_TRACKING_SECRET;
  if (!trackingSecret || !process.env.RESEND_API_KEY || !process.env.EMAIL_FROM)
    throw new Error("Email notification is not configured.");
  const key = createHmac("sha256", trackingSecret)
    .update(order.idempotency_key)
    .digest("hex");
  const link = `${siteOrigin()}/track#${order.reference}:${key}`;
  const label = eventLabel[job.event] || job.event;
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
      subject: `Saffron Co. · ${order.reference} · Order ${label}`,
      text: `Your order ${order.reference} has been ${label}.\nOrder total: ${money(order.total_minor)}. Payment method: cash on delivery.\n${job.event === "dispatched" ? `Courier: ${order.carrier}\nTracking number: ${order.tracking_number}\n` : ""}\nView your order securely: ${link}\n\nThank you for choosing Saffron Co.`,
    }),
  });
  if (!response.ok) throw new Error("Email service rejected the notification.");
}

function whatsappNumber(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  if (!/^92\d{10}$/.test(digits))
    throw new Error("The order has an invalid WhatsApp number.");
  return digits;
}

async function sendWhatsAppConfirmation(order: NotificationOrder) {
  const accessToken = process.env.META_WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  const templateName = process.env.META_WHATSAPP_CONFIRM_TEMPLATE;
  const actionSecret = process.env.WHATSAPP_ACTION_SECRET;
  const apiVersion = process.env.META_WHATSAPP_GRAPH_API_VERSION;
  if (
    !accessToken ||
    !phoneNumberId ||
    !templateName ||
    !actionSecret ||
    !apiVersion
  )
    throw new Error("WhatsApp order confirmation is not configured.");
  if (!/^v\d+\.\d+$/.test(apiVersion))
    throw new Error("WhatsApp Graph API version is invalid.");

  const payload = (action: "confirm" | "cancel") => {
    const token = createHmac("sha256", actionSecret)
      .update(`${order.id}:${action}`)
      .digest("hex");
    return `${action}:${order.id}:${token}`;
  };
  const response = await fetch(
    `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: whatsappNumber(order.delivery.phone),
        type: "template",
        template: {
          name: templateName,
          language: {
            code: process.env.META_WHATSAPP_TEMPLATE_LANGUAGE || "en",
          },
          components: [
            {
              type: "body",
              parameters: [{ type: "text", text: order.reference }],
            },
            {
              type: "button",
              sub_type: "quick_reply",
              index: "0",
              parameters: [{ type: "payload", payload: payload("confirm") }],
            },
            {
              type: "button",
              sub_type: "quick_reply",
              index: "1",
              parameters: [{ type: "payload", payload: payload("cancel") }],
            },
          ],
        },
      }),
    },
  );
  if (!response.ok)
    throw new Error("WhatsApp rejected the order confirmation message.");
}

async function updateJob(id: string, patch: Record<string, unknown>) {
  await supabase(`/rest/v1/notification_jobs?id=eq.${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function sendNotifications() {
  if (isLocal())
    return {
      sent: 0,
      failed: 0,
      message: "Email and WhatsApp delivery are disabled in development.",
    };
  const jobs = await rpc<NotificationJob[]>("claim_notifications", {});
  let sent = 0;
  let failed = 0;
  for (const job of jobs) {
    try {
      const rows = await supabase<NotificationOrder[]>(
        `/rest/v1/orders?id=eq.${job.order_id}&select=id,reference,idempotency_key,delivery,total_minor,carrier,tracking_number`,
      );
      const order = rows[0];
      if (!order) throw new Error("Notification order is missing.");

      if (!job.email_sent_at) {
        await sendEmail(job, order);
        await updateJob(job.id, { email_sent_at: new Date().toISOString() });
      }
      if (job.event === "confirmed" && !job.whatsapp_sent_at) {
        if (order.delivery.whatsappUpdates === true)
          await sendWhatsAppConfirmation(order);
        else
          console.warn(
            "Skipped WhatsApp notification without customer opt-in",
            {
              orderReference: order.reference,
            },
          );
        await updateJob(job.id, {
          whatsapp_sent_at: new Date().toISOString(),
        });
      }
      await updateJob(job.id, {
        status: "sent",
        locked_until: null,
      });
      sent++;
    } catch (error) {
      failed++;
      console.error("Order notification delivery failed", {
        jobId: job.id,
        event: job.event,
        error:
          error instanceof Error ? error.message : "Unknown delivery error.",
      });
      try {
        await updateJob(job.id, {
          status: "failed",
          locked_until: null,
        });
      } catch (updateError) {
        console.error("Unable to update failed notification job", {
          jobId: job.id,
          error:
            updateError instanceof Error
              ? updateError.message
              : "Unknown database error.",
        });
      }
    }
  }
  return { sent, failed };
}
