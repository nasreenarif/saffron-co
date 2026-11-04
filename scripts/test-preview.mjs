import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3100";
const staffCookie = process.env.TEST_STAFF_COOKIE;
assert.ok(
  staffCookie,
  "Set TEST_STAFF_COOKIE to an authenticated local staff session before running API mutation checks.",
);
async function request(path, method = "GET", body) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: base,
      Cookie: staffCookie,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
}
const initial = (await request("/api/admin")).data;
assert.ok(initial.products, "Start the local development preview first.");
const product = initial.products.find((p) => p.id === "sc-02");
const input = {
  customer: {
    name: "API Test Customer",
    email: "test@example.com",
    phone: "03001234567",
    address: "123 Fictional Test Street",
    city: "Lahore",
  },
  lines: [{ productId: product.id, quantity: 1, price: 1 }],
  idempotencyKey: randomUUID(),
};
const first = await request("/api/orders", "POST", input);
assert.equal(first.status, 201, JSON.stringify(first.data));
try {
  assert.equal(
    first.data.total,
    product.price +
      (initial.settings.freeShippingThreshold > 0 &&
      product.price >= initial.settings.freeShippingThreshold
        ? 0
        : initial.settings.shippingFee),
  );
  const retry = await request("/api/orders", "POST", input);
  assert.equal(retry.status, 201, JSON.stringify(retry.data));
  assert.equal(retry.data.reference, first.data.reference);
  assert.equal(
    (
      await request("/api/orders", "POST", {
        ...input,
        lines: [{ productId: product.id, quantity: 2 }],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/api/orders", "POST", {
        ...input,
        idempotencyKey: randomUUID(),
        lines: [{ productId: product.id, quantity: 99 }],
      })
    ).status,
    400,
  );
  const after = (await request("/api/admin")).data;
  assert.equal(
    after.products.find((p) => p.id === product.id).stock,
    product.stock - 1,
  );
  assert.equal(after.orders.length, initial.orders.length + 1);
  const order = after.orders.find((o) => o.reference === first.data.reference);
  assert.equal(
    (
      await request("/api/admin", "PATCH", {
        type: "order",
        id: order.id,
        status: "Delivered",
      })
    ).status,
    400,
  );
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await request("/api/admin", "PATCH", {
          type: "order",
          id: order.id,
          status: "Cancelled",
        })
      ).status,
      200,
    );
  const final = (await request("/api/admin")).data;
  assert.equal(
    final.products.find((p) => p.id === product.id).stock,
    product.stock,
  );
  console.log(
    "PASS: trusted totals, retry idempotency, changed-payload rejection, stock limits, order transitions and single stock restoration. Test order remains cancelled for inspection.",
  );
} finally {
  const current = (await request("/api/admin")).data;
  const created = current.orders.find(
    (o) => o.reference === first.data.reference,
  );
  if (created && created.status !== "Cancelled") {
    const cleanup = await request("/api/admin", "PATCH", {
      type: "order",
      id: created.id,
      status: "Cancelled",
    });
    assert.equal(
      cleanup.status,
      200,
      "Cancel the fictional test order after failures too.",
    );
  }
}
