import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { products, defaultSettings } from "../packages/core/index.ts";

const originalCwd = process.cwd();
const directory = await mkdtemp(path.join(os.tmpdir(), "saffron-admin-"));
process.chdir(directory);
process.env.SAFFRON_DEMO_MODE = "true";
process.env.NODE_ENV = "development";
const store = await import("../apps/web/lib/local-store.ts");
after(async () => {
  process.chdir(originalCwd);
  const resolved = path.resolve(directory);
  assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
  assert.ok(path.basename(resolved).startsWith("saffron-admin-"));
  await rm(resolved, { recursive: true, force: true });
});
const product = (overrides = {}) => ({
  ...products[0],
  id: randomUUID(),
  slug: "admin-" + randomUUID(),
  ...overrides,
});
const customer = {
  name: "Admin Test Customer",
  email: "test@example.com",
  phone: "03001234567",
  address: "123 Fictional Street",
  city: "Lahore",
  country: "PK",
  region: "Punjab",
};
const orderFor = (p) =>
  store.createOrder({
    customer,
    lines: [{ productId: p.id, quantity: 1 }],
    idempotencyKey: randomUUID(),
  });
const savedOrder = async (reference) =>
  (await store.dashboard()).orders.find((o) => o.reference === reference);

test("hidden products stay editable in admin but are excluded from the storefront and checkout", async () => {
  const p = await store.updateProduct(product({ published: false }));
  assert.ok(
    (await store.dashboard()).products.some((item) => item.id === p.id),
  );
  assert.ok(!(await store.catalog()).some((item) => item.id === p.id));
  await assert.rejects(orderFor(p), /no longer available/);
});
test("product edits persist, including descriptions, visibility, fractional price and zero stock", async () => {
  const p = await store.updateProduct({
    ...products[0],
    expectedStock: products[0].stock,
    detail: "Edited full description",
    price: 145050,
    stock: 0,
  });
  const saved = (await store.dashboard()).products.find(
    (item) => item.id === p.id,
  );
  assert.equal(saved.detail, "Edited full description");
  assert.equal(saved.sample, false);
  assert.equal(saved.price, 145050);
  assert.equal(saved.stock, 0);
  await assert.rejects(orderFor(saved), /available/);
});
test("duplicate slugs, unverified approval and invalid numbers are rejected without saving", async () => {
  const p = await store.updateProduct(product());
  await assert.rejects(
    store.updateProduct(product({ slug: p.slug })),
    /already in use/,
  );
  for (const changes of [
    { stock: -1 },
    { stock: 1.5 },
    { price: NaN },
    { approved: true },
  ]) {
    await assert.rejects(
      store.updateProduct({ ...p, expectedStock: p.stock, ...changes }),
    );
  }
  assert.deepEqual(
    (await store.dashboard()).products.find((item) => item.id === p.id),
    p,
  );
});
test("stale product edits cannot overwrite inventory sold since the editor opened", async () => {
  const p = await store.updateProduct(product({ stock: 4 }));
  await orderFor(p);
  await assert.rejects(
    store.updateProduct({ ...p, name: "Stale name", expectedStock: 4 }),
    /stock changed/i,
  );
  assert.equal(
    (await store.dashboard()).products.find((item) => item.id === p.id).stock,
    3,
  );
});
test("orders require valid transitions and dispatch details; completed orders cannot be reopened", async () => {
  const p = await store.updateProduct(product({ stock: 4 }));
  const result = await orderFor(p);
  const o = await savedOrder(result.reference);
  await assert.rejects(
    store.updateOrder({ id: o.id, status: "Delivered" }),
    /not available/,
  );
  await store.updateOrder({ id: o.id, status: "Confirmed" });
  await assert.rejects(
    store.updateOrder({
      id: o.id,
      status: "Dispatched",
      carrier: " ",
      trackingNumber: "",
    }),
    /courier/,
  );
  await store.updateOrder({
    id: o.id,
    status: "Dispatched",
    carrier: "Test Courier",
    trackingNumber: "TEST-TRACK",
  });
  await store.updateOrder({ id: o.id, status: "Delivered" });
  await assert.rejects(
    store.updateOrder({ id: o.id, status: "Cancelled" }),
    /not available/,
  );
  assert.equal((await savedOrder(result.reference)).status, "Delivered");
  assert.equal(
    (await store.dashboard()).products.find((item) => item.id === p.id).stock,
    3,
  );
});
test("cancelling an order twice restores stock only once", async () => {
  const p = await store.updateProduct(product({ stock: 4 }));
  const result = await orderFor(p);
  const o = await savedOrder(result.reference);
  await store.updateOrder({ id: o.id, status: "Cancelled" });
  await store.updateOrder({ id: o.id, status: "Cancelled" });
  assert.equal(
    (await store.dashboard()).products.find((item) => item.id === p.id).stock,
    4,
  );
});
test("settings reject invalid fees, email and incomplete launch policies without replacing saved settings", async () => {
  const settings = {
    ...defaultSettings,
    shippingFee: 25050,
    freeShippingThreshold: 0,
  };
  await store.updateSettings(settings);
  for (const changes of [
    { shippingFee: -1 },
    { supportEmail: "invalid" },
    { checkoutEnabled: true },
    {
      checkoutEnabled: true,
      supportEmail: "test@example.com",
      deliveryEstimate: " ",
      privacyPolicy: " ",
      returnsPolicy: " ",
      termsPolicy: " ",
    },
  ]) {
    await assert.rejects(store.updateSettings({ ...settings, ...changes }));
  }
  assert.deepEqual(await store.settings(), settings);
});
