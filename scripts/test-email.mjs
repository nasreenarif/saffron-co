import assert from "node:assert/strict";
import { test } from "node:test";
import { orderEmail, deliverOrderEmail } from "../apps/web/lib/order-email.ts";

const order = {
  reference: "SC-EMAILTEST",
  delivery: {
    name: "Test <Recipient>",
    email: "test@example.com",
    phone: "03001234567",
    country: "PK",
    address: "12 Fictional Street",
    addressLine2: "Unit 3",
    city: "Lahore",
    region: "Punjab",
    postalCode: "54000",
  },
  subtotal_minor: 245050,
  shipping_minor: 25000,
  total_minor: 270050,
  order_items: [
    {
      product_name: "Face wash <script>alert(1)</script>",
      quantity: 2,
      unit_price_minor: 122525,
    },
  ],
  carrier: "Test Courier",
  tracking_number: "TRACK-123",
};
const trackingUrl = "https://saffron.example/track#SC-EMAILTEST:private-token";
test("confirmation includes order snapshot, address, fractional PKR totals and private tracking", () => {
  const email = orderEmail(order, "confirmation", trackingUrl);
  assert.match(email.subject, /received your order.*SC-EMAILTEST/);
  for (const value of [
    "2,450.5",
    "2,700.5",
    "250",
    "Unit 3",
    "Lahore",
    "Punjab",
    "54000",
    "Pakistan",
    trackingUrl,
    "cash on delivery",
  ])
    assert.ok(email.text.includes(value), value);
  assert.ok(email.html.includes("&lt;script&gt;"));
  assert.ok(email.html.includes("Test &lt;Recipient&gt;"));
  assert.ok(!email.html.includes("<script>"));
});
test("dispatch and cancellation have truthful, event-specific instructions", () => {
  const dispatched = orderEmail(order, "dispatched", trackingUrl);
  assert.match(dispatched.text, /Test Courier[\s\S]*TRACK-123/);
  const cancelled = orderEmail(order, "cancelled", trackingUrl);
  assert.match(cancelled.text, /No payment is due/);
  assert.doesNotMatch(cancelled.text, /Payment method: cash/);
  assert.throws(() => orderEmail(order, "unknown-event", trackingUrl));
  assert.throws(() => orderEmail(order, "confirmation", "javascript:alert(1)"));
});
test("provider request sends HTML/text only to the customer, retaining job id across retries", async () => {
  const requests = [];
  const transport = async (url, init) => {
    requests.push({ url, ...init });
    return new Response("{}", { status: requests.length === 1 ? 503 : 200 });
  };
  const job = {
    id: "email-job-123",
    event: "confirmation",
    order,
    trackingUrl,
  };
  const config = {
    apiKey: "test-only-key",
    from: "Saffron Co. <orders@saffron.example>",
  };
  await assert.rejects(
    deliverOrderEmail(config, job, transport),
    /unavailable/,
  );
  await deliverOrderEmail(config, job, transport);
  for (const request of requests) {
    assert.equal(request.url, "https://api.resend.com/emails");
    assert.equal(request.headers["Idempotency-Key"], job.id);
    const payload = JSON.parse(request.body);
    assert.deepEqual(payload.to, [order.delivery.email]);
    assert.equal(payload.from, config.from);
    assert.ok(payload.html && payload.text);
  }
});
