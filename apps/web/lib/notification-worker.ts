import { createHmac } from "node:crypto";
import { deliverOrderEmail, type EmailOrder } from "./order-email.ts";
import type { EmailConfig } from "./email-settings.ts";
export type NotificationJob = {
  id: string;
  order_id: string;
  event: string;
  attempts: number;
};
export type NotificationResult = {
  sent: number;
  failed: number;
  deferred: number;
};
type Options = {
  config: EmailConfig;
  origin: string;
  trackingSecret: string;
  jobs: NotificationJob[];
  loadOrder: (id: string) => Promise<EmailOrder & { idempotency_key: string }>;
  // Return false if another worker already owns the lease. Never overwrite it.
  complete: (
    job: NotificationJob,
    result: Record<string, unknown>,
  ) => Promise<boolean>;
  deliver?: typeof deliverOrderEmail;
  now?: () => number;
  signal?: AbortSignal;
};
export async function processNotificationJobs(
  options: Options,
): Promise<NotificationResult> {
  const result = { sent: 0, failed: 0, deferred: 0 };
  const now = options.now || Date.now;
  for (const job of options.jobs) {
    if (options.signal?.aborted) {
      result.deferred++;
      continue;
    }
    let providerId: string | undefined;
    try {
      const order = await options.loadOrder(job.order_id);
      options.signal?.throwIfAborted();
      const token = createHmac("sha256", options.trackingSecret)
        .update(order.idempotency_key)
        .digest("hex");
      providerId = await (options.deliver || deliverOrderEmail)(
        options.config,
        {
          id: job.id,
          event: job.event,
          order,
          trackingUrl:
            options.origin + "/track#" + order.reference + ":" + token,
        },
        undefined,
        options.signal,
      );
      if (!providerId) throw new Error("Missing provider acknowledgement.");
    } catch {
      if (options.signal?.aborted) {
        // Keep the durable lease: delivery might have reached the provider.
        // A later invocation retries with the same idempotency key.
        result.deferred++;
        continue;
      }
      result.failed++;
      await options
        .complete(job, {
          status: "failed",
          locked_until:
            job.attempts >= 5
              ? null
              : new Date(
                  now() + Math.min(30, 2 ** job.attempts) * 60000,
                ).toISOString(),
          last_error:
            job.attempts >= 5 ? "attempts_exhausted" : "delivery_failed",
        })
        .catch(() => {
          result.deferred++;
        });
      continue;
    }
    try {
      const updated = await options.complete(job, {
        status: "sent",
        locked_until: null,
        last_error: null,
        provider_id: providerId,
      });
      if (updated) result.sent++;
      else result.deferred++;
    } catch {
      // Delivery may already have succeeded. Leave the lease intact. Retrying
      // within the DB's 23-hour window reuses the same provider idempotency key.
      result.deferred++;
    }
  }
  return result;
}
