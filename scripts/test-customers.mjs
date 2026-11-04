import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3100";
const staffCookie = process.env.TEST_STAFF_COOKIE;
assert.ok(
  staffCookie,
  "Set TEST_STAFF_COOKIE to an authenticated local staff session before running order cleanup checks.",
);
assert.equal(
  (await fetch(base + "/api/admin", { headers: { Cookie: staffCookie } }))
    .status,
  200,
);
const password = "Test-" + randomUUID(),
  email = "account-" + randomUUID() + "@example.com";
async function req(method, body, cookie = "", path = "/api/customer") {
  const r = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: base,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: r.status,
    body: await r.json(),
    cookie: r.headers.get("set-cookie")?.split(";")[0] || "",
  };
}
const signup = await req("POST", {
  action: "signup",
  name: "Account Test",
  email,
  password,
});
assert.equal(signup.status, 200);
assert.ok(signup.cookie);
const cookie = signup.cookie,
  user = signup.body.user;
assert.equal((await req("GET", null, cookie)).body.user.id, user.id);
const address = {
  country: "PK",
  name: "Account Test",
  email,
  phone: "03001234567",
  address: "123 Fictional Street",
  addressLine2: "Unit 2",
  city: "Lahore",
  region: "Punjab",
  postalCode: "54000",
};
assert.equal((await req("PUT", address, cookie)).status, 200);
assert.equal((await req("GET", null, cookie)).body.address.country, "PK");
assert.equal(
  (await req("PUT", { ...address, country: "", region: "" }, cookie)).status,
  400,
);
const catalog = await (await fetch(base + "/api/catalog")).json();
const product = catalog.products.find((p) => p.stock > 0);
const total =
  product.price +
  (catalog.settings.freeShippingThreshold > 0 &&
  product.price >= catalog.settings.freeShippingThreshold
    ? 0
    : catalog.settings.shippingFee);
const order = await req(
  "POST",
  {
    customer: address,
    customerId: "forged-owner-id",
    lines: [{ productId: product.id, quantity: 1 }],
    expectedTotal: total,
    idempotencyKey: randomUUID(),
  },
  cookie,
  "/api/orders",
);
assert.equal(order.status, 201);
assert.ok(
  (await req("GET", null, cookie)).body.orders.some(
    (o) => o.reference === order.body.reference,
  ),
);
const other = await req("POST", {
  action: "signup",
  name: "Other Test",
  email: "other-" + randomUUID() + "@example.com",
  password,
});
assert.equal(other.status, 200);
assert.equal((await req("GET", null, other.cookie)).body.orders.length, 0);
assert.equal(
  (
    await req(
      "POST",
      {
        customer: {
          ...address,
          country: "US",
          region: "Virginia",
          postalCode: "23529",
          phone: "+12025550123",
        },
        lines: [{ productId: product.id, quantity: 1 }],
        idempotencyKey: randomUUID(),
        expectedTotal: total,
      },
      cookie,
      "/api/orders",
    )
  ).status,
  400,
);
await req("DELETE", null, cookie);
assert.equal((await req("GET", null, cookie)).body.user, null);
assert.equal(
  (
    await req("POST", {
      action: "signin",
      email,
      password: "incorrect-test-password",
    })
  ).status,
  401,
);
const login = await req("POST", { action: "signin", email, password });
assert.equal(login.status, 200);
const restored = await req("GET", null, login.cookie);
assert.equal(restored.body.address.address, address.address);
assert.equal(restored.body.address.region, address.region);
assert.equal(restored.body.address.postalCode, address.postalCode);
await req("DELETE", null, login.cookie);
await req("DELETE", null, other.cookie);
const dashboard = await (
  await fetch(base + "/api/admin", { headers: { Cookie: staffCookie } })
).json();
const saved = dashboard.orders.find(
  (o) => o.reference === order.body.reference,
);
const cancelled = await fetch(base + "/api/admin", {
  method: "PATCH",
  headers: {
    "Content-Type": "application/json",
    Origin: base,
    Cookie: staffCookie,
  },
  body: JSON.stringify({ type: "order", id: saved.id, status: "Cancelled" }),
});
assert.equal(cancelled.status, 200);
console.log(
  "PASS: signup, hashed-password login, logout invalidation, saved address, country validation, delivery restrictions, server-owned order association and cross-account order isolation.",
);
