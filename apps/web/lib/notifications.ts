import "server-only";
import { readEmailConfig } from "./email-settings";
import { supabase } from "./supabase";
import { siteOrigin, isLocal } from "./config";
import {
  processNotificationJobs,
  type NotificationJob,
} from "./notification-worker";
import type { EmailOrder } from "./order-email";
// Stop before the host's 60-second limit; leases recover unfinished work.
export async function sendNotifications(deadline = Date.now() + 45000) {
  if (isLocal())
    return {
      sent: 0,
      failed: 0,
      deferred: 0,
      message: "Email delivery is disabled in development.",
    };
  const config = readEmailConfig();
  const trackingSecret = process.env.ORDER_TRACKING_SECRET;
  if (!trackingSecret)
    throw new Error("Configure order tracking before processing email.");
  const signal = AbortSignal.timeout(Math.max(1, deadline - Date.now()));
  const jobs = await supabase<NotificationJob[]>(
    "/rest/v1/rpc/claim_notifications",
    {
      method: "POST",
      signal,
      body: JSON.stringify({ p_recipient: config.testRecipient || null }),
    },
  );
  const result = await processNotificationJobs({
    config,
    signal,
    jobs,
    trackingSecret,
    origin: siteOrigin(),
    loadOrder: async (id) => {
      const rows = await supabase<(EmailOrder & { idempotency_key: string })[]>(
        "/rest/v1/orders?id=eq." +
          encodeURIComponent(id) +
          "&select=reference,idempotency_key,delivery,subtotal_minor,shipping_minor,total_minor,carrier,tracking_number,order_items(product_name,quantity,unit_price_minor)",
        { signal },
      );
      if (!rows[0]) throw new Error("Order missing.");
      return rows[0];
    },
    complete: async (job, result) => {
      const rows = await supabase<{ id: string }[]>(
        "/rest/v1/notification_jobs?id=eq." +
          encodeURIComponent(job.id) +
          "&status=eq.processing&attempts=eq." +
          job.attempts +
          "&select=id",
        {
          method: "PATCH",
          signal,
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(result),
        },
      );
      return rows.length === 1;
    },
  });
  if (signal.aborted) return { ...result, needsReview: true };
  const attention = await supabase<{ id: string }[]>(
    "/rest/v1/notification_jobs?select=id&status=eq.failed&or=(attempts.gte.5,last_error.eq.retry_window_expired)&limit=1",
    { signal },
  );
  return { ...result, needsReview: attention.length > 0 };
}
