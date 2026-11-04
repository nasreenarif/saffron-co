import { addressRules, money, type Customer } from "@saffron/core";
import { assertEmailRecipient, type EmailConfig } from "./email-settings.ts";

export type EmailOrder = {
  reference: string;
  delivery: Customer;
  subtotal_minor: number;
  shipping_minor: number;
  total_minor: number;
  carrier?: string;
  tracking_number?: string;
  order_items: {
    product_name: string;
    quantity: number;
    unit_price_minor: number;
  }[];
};

const eventCopy: Record<string, [string, string]> = {
  confirmation: [
    "We've received your order",
    "Thank you for choosing Saffron Co. Your order is received and awaiting confirmation.",
  ],
  confirmed: [
    "Your order is confirmed",
    "We're preparing your order with care.",
  ],
  dispatched: [
    "Your order is on its way",
    "Your order has been handed to the courier.",
  ],
  delivered: [
    "Your order has been delivered",
    "We hope you enjoy your everyday ritual.",
  ],
  cancelled: [
    "Your order has been cancelled",
    "Your order has been cancelled. No cash-on-delivery payment is due.",
  ],
};
const escapeHtml = (value: string | number) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );

export function orderEmail(
  order: EmailOrder,
  event: string,
  trackingUrl: string,
) {
  const copy = eventCopy[event];
  if (!copy) throw new Error("Unsupported notification event.");
  const url = new URL(trackingUrl);
  if (!["https:", "http:"].includes(url.protocol))
    throw new Error("Invalid tracking URL.");
  const address = [
    order.delivery.name,
    order.delivery.address,
    order.delivery.addressLine2,
    [order.delivery.city, order.delivery.region, order.delivery.postalCode]
      .filter(Boolean)
      .join(", "),
    addressRules(order.delivery.country)?.name || order.delivery.country,
  ].filter((part): part is string => !!part);
  const items = order.order_items.map(
    (item) =>
      `${item.product_name} × ${item.quantity} — ${money(item.unit_price_minor * item.quantity)}`,
  );
  const totals = `Subtotal: ${money(order.subtotal_minor)}\nDelivery: ${money(order.shipping_minor)}\nTotal: ${money(order.total_minor)}`;
  const courier =
    event === "dispatched"
      ? `Courier: ${order.carrier || ""}\nTracking number: ${order.tracking_number || ""}`
      : "";
  const payment =
    event === "cancelled"
      ? "No payment is due for this cancelled order."
      : "Payment method: cash on delivery. No online payment has been taken.";
  return {
    subject: `${copy[0]} · ${order.reference} · Saffron Co.`,
    text: `${copy[0]}\n\n${copy[1]}\nOrder: ${order.reference}\n\n${items.join("\n")}\n\n${totals}\n${payment}\n\nDelivery address\n${address.join("\n")}\n\n${courier ? courier + "\n\n" : ""}View your order securely: ${trackingUrl}\nKeep this private link safe.\n\nSaffron Co. — A little care, every day.`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#faf7f0;color:#393b2e;font-family:Arial,sans-serif;line-height:1.6"><div style="max-width:560px;margin:24px auto;padding:28px;background:#fffdf7;border:1px solid #e3dfd3;border-radius:12px"><p style="font:30px Georgia,serif;color:#9f4e2e">Saffron Co.</p><h1 style="font:28px Georgia,serif">${escapeHtml(copy[0])}</h1><p>${escapeHtml(copy[1])}</p><p><strong>Order ${escapeHtml(order.reference)}</strong></p><table style="width:100%;border-collapse:collapse"><caption style="text-align:left;font-weight:bold">Your order</caption><thead><tr><th scope="col" style="text-align:left">Item</th><th scope="col">Qty</th><th scope="col" style="text-align:right">Amount</th></tr></thead><tbody>${order.order_items.map((item) => `<tr><td style="padding:12px 0;border-bottom:1px solid #e3dfd3">${escapeHtml(item.product_name)}</td><td style="text-align:center">${item.quantity}</td><td style="text-align:right">${escapeHtml(money(item.unit_price_minor * item.quantity))}</td></tr>`).join("")}</tbody></table><p>Subtotal: ${escapeHtml(money(order.subtotal_minor))}<br>Delivery: ${escapeHtml(money(order.shipping_minor))}<br><strong>Total: ${escapeHtml(money(order.total_minor))}</strong></p><p>${escapeHtml(payment)}</p><h2 style="font:22px Georgia,serif">Delivery address</h2><p>${address.map(escapeHtml).join("<br>")}</p>${courier ? `<p>${escapeHtml(courier).replace(/\n/g, "<br>")}</p>` : ""}<p style="margin:28px 0"><a href="${escapeHtml(trackingUrl)}" style="display:inline-block;padding:12px 22px;background:#9f4e2e;color:white;border-radius:6px;text-decoration:none">View your order</a></p><p style="font-size:12px">Keep this private tracking link safe.</p><p>A little care, every day.<br>Saffron Co.</p></div></body></html>`,
  };
}

// The transport argument lets tests exercise requests without sending customer mail.
export async function deliverOrderEmail(
  config: EmailConfig,
  job: {
    id: string;
    event: string;
    order: EmailOrder;
    trackingUrl: string;
    preview?: boolean;
  },
  transport: typeof fetch = fetch,
  signal?: AbortSignal,
) {
  assertEmailRecipient(config, job.order.delivery.email);
  const message = orderEmail(job.order, job.event, job.trackingUrl);
  if (job.preview) {
    message.subject = "[Email test] Saffron Co. order confirmation preview";
    const notice =
      "EMAIL TEST — No order was placed. The products, prices and address below are fictional. No payment or delivery is due.";
    message.text = notice + "\n\n" + message.text;
    message.html = message.html.replace(
      /(<body[^>]*>)/,
      '$1<p style="padding:16px;background:#fff0c2;color:#393b2e;font-family:Arial,sans-serif">' +
        notice +
        "</p>",
    );
  }
  const response = await transport("https://api.resend.com/emails", {
    method: "POST",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(12000)])
      : AbortSignal.timeout(12000),
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": job.id,
    },
    body: JSON.stringify({
      from: config.from,
      to: [job.order.delivery.email],
      ...message,
    }),
  });
  if (!response.ok)
    throw new Error(`Email service unavailable (HTTP ${response.status}).`);
  const result = await response.json().catch(() => ({}));
  return typeof result.id === "string" ? result.id : undefined;
}
