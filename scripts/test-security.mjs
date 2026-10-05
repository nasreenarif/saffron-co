import assert from "node:assert/strict";
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3100";
const request = (path, body, headers = {}) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
assert.equal(
  (await request("/api/orders", {}, { Origin: "https://unrelated.example" }))
    .status,
  403,
);
assert.equal(
  (await request("/api/orders", { padding: "x".repeat(17000) })).status,
  413,
);
assert.equal(
  (
    await fetch(base + "/api/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
  ).status,
  403,
);
assert.equal(
  (
    await request("/api/track", {
      reference: "SC-UNKNOWN",
      token: "x".repeat(64),
    })
  ).status,
  400,
);
assert.equal((await fetch(base + "/api/notifications")).status, 401);
assert.equal((await fetch(base + "/api/customer-addresses")).status, 401);
assert.equal(
  (
    await request(
      "/api/customer-auth",
      { action: "signup" },
      { Origin: "https://unrelated.example" },
    )
  ).status,
  403,
);
assert.equal(
  (
    await request(
      "/api/customer-auth",
      {
        action: "change-password",
        currentPassword: "current-password",
        password: "new-password-long-enough",
      },
      { Origin: base },
    )
  ).status,
  401,
);
assert.equal(
  (
    await request(
      "/api/customer-addresses",
      {
        label: "Home",
        recipientName: "Test Customer",
        phone: "03001234567",
        address: "123 Fictional Street",
        city: "Lahore",
        isDefault: true,
      },
      { Origin: base },
    )
  ).status,
  401,
);
assert.equal(
  (
    await request(
      "/api/customer-auth",
      {
        action: "reset-password",
        password: "new-password-long-enough",
      },
      { Origin: base },
    )
  ).status,
  401,
);
assert.equal(
  (
    await fetch(base + "/api/webhooks/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
  ).status,
  401,
);
if (process.env.TEST_PRODUCTION === "true") {
  assert.equal((await fetch(base + "/api/admin")).status, 401);
  assert.equal((await fetch(base + "/api/auth")).status, 401);
  const r = await request("/api/orders", {
    customer: {
      name: "Test User",
      email: "test@example.com",
      phone: "03001234567",
      address: "123 Fictional Street",
      city: "Lahore",
    },
    lines: [{ productId: "sc-01", quantity: 1 }],
    idempotencyKey: "production-gate-test",
    expectedTotal: 170000,
  });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /getting ready/);
}
console.log(
  "PASS: cross-origin mutations, oversized payloads, private tracking, cron authorization" +
    (process.env.TEST_PRODUCTION === "true"
      ? ", production staff access and launch gates."
      : "."),
);
