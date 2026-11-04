// Runs the real production Next server against a loopback-only fake auth/database service.
// No hosted credentials, customer data or messages are used.
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const staffId = "11111111-1111-4111-8111-111111111111";
const outsiderId = "22222222-2222-4222-8222-222222222222";
const revoked = new Set();
let settingsWrites = 0;
const api = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length
    ? JSON.parse(Buffer.concat(chunks).toString())
    : {};
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  const reply = (data, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (url.pathname === "/auth/v1/token") {
    if (body.password !== "fictional-test-password")
      return reply({ error: "Invalid login" }, 400);
    const staff = body.email === "staff@example.com";
    return reply({
      access_token: staff ? "staff-test-token" : "outsider-test-token",
      expires_in: 3600,
      user: { id: staff ? staffId : outsiderId },
    });
  }
  if (url.pathname === "/auth/v1/user") {
    if (
      revoked.has(token) ||
      !["staff-test-token", "outsider-test-token"].includes(token)
    )
      return reply({}, 401);
    return reply({ id: token === "staff-test-token" ? staffId : outsiderId });
  }
  if (url.pathname === "/auth/v1/logout") {
    revoked.add(token);
    return reply({});
  }
  if (url.pathname === "/rest/v1/staff")
    return reply(
      url.searchParams.get("user_id") === "eq." + staffId
        ? [{ user_id: staffId }]
        : [],
    );
  if (url.pathname === "/rest/v1/rpc/consume_rate_limit") return reply(true);
  if (url.pathname === "/rest/v1/rpc/save_store_settings") {
    settingsWrites++;
    return reply(null);
  }
  if (
    [
      "/rest/v1/variants",
      "/rest/v1/orders",
      "/rest/v1/notification_jobs",
      "/rest/v1/store_settings",
    ].includes(url.pathname)
  )
    return reply([]);
  return reply({ error: "Unimplemented test endpoint" }, 404);
});
api.listen(0, "127.0.0.1");
await once(api, "listening");
const reserve = http.createServer();
reserve.listen(0, "127.0.0.1");
await once(reserve, "listening");
const port = reserve.address().port;
await new Promise((resolve) => reserve.close(resolve));
const base = `http://127.0.0.1:${port}`;
const child = spawn(
  process.execPath,
  [
    path.join(root, "node_modules/next/dist/bin/next"),
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    cwd: path.join(root, "apps/web"),
    windowsHide: true,
    env: {
      ...process.env,
      NODE_ENV: "production",
      SAFFRON_DEMO_MODE: "true",
      SITE_URL: base,
      SUPABASE_URL: `http://127.0.0.1:${api.address().port}`,
      SUPABASE_ANON_KEY: "test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
      LAUNCH_APPROVED: "false",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      CRON_SECRET: "test-scheduler-secret",
      ORDER_TRACKING_SECRET: "test-tracking-secret",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let logs = "";
child.stdout.on("data", (chunk) => {
  logs = (logs + chunk).slice(-6000);
});
child.stderr.on("data", (chunk) => {
  logs = (logs + chunk).slice(-6000);
});
async function request(
  route,
  method = "GET",
  body,
  cookie = "",
  origin = base,
) {
  return fetch(base + route, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
}
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null)
      throw new Error("Test server stopped: " + logs);
    try {
      if (
        (await fetch(base + "/api/auth", { signal: AbortSignal.timeout(1000) }))
          .status === 401
      ) {
        ready = true;
        break;
      }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, "Production server must start; run npm run build first.");
  for (const origin of [
    "https://unrelated.example",
    base.replace("127.0.0.1", "localhost"),
    "",
  ]) {
    const response = await request("/api/customer", "POST", {}, "", origin);
    assert.equal(response.status, 403);
    assert.equal(
      (await response.json()).error,
      "This request origin is not allowed.",
    );
  }
  assert.equal((await request("/api/admin")).status, 401);
  assert.equal(
    (await request("/api/admin", "PATCH", { type: "settings" })).status,
    401,
  );
  assert.equal(
    (
      await request(
        "/api/admin",
        "GET",
        undefined,
        "saffron_customer=staff-test-token",
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await request(
        "/api/admin",
        "GET",
        undefined,
        "saffron_session=forged-token",
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await request(
        "/api/admin",
        "GET",
        undefined,
        "saffron_session=outsider-test-token",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/api/auth", "POST", {
        email: "staff@example.com",
        password: "wrong",
      })
    ).status,
    401,
  );
  const denied = await request("/api/auth", "POST", {
    email: "customer@example.com",
    password: "fictional-test-password",
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("set-cookie"), null);
  const login = await request("/api/auth", "POST", {
    email: "staff@example.com",
    password: "fictional-test-password",
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie");
  for (const flag of [/HttpOnly/i, /Secure/i, /SameSite=strict/i])
    assert.match(setCookie, flag);
  const cookie = setCookie.split(";")[0];
  const dashboard = await request("/api/admin", "GET", undefined, cookie);
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.headers.get("cache-control"), "no-store");
  assert.equal(
    (await dashboard.json()).mode,
    "production",
    "Development bypass must be ignored in production.",
  );
  assert.equal(
    (
      await request(
        "/api/admin",
        "PATCH",
        { type: "settings" },
        cookie,
        "https://unrelated.example",
      )
    ).status,
    403,
  );
  for (const data of [
    null,
    [],
    { type: "unknown" },
    { type: "settings", settings: { shippingFee: -1 } },
  ])
    assert.equal(
      (await request("/api/admin", "PATCH", data, cookie)).status,
      400,
    );
  assert.equal(settingsWrites, 0);
  const settings = {
    shippingFee: 25000,
    freeShippingThreshold: 300000,
    checkoutEnabled: false,
    supportEmail: "owner@example.com",
    supportPhone: "",
    deliveryEstimate: "",
    returnsPolicy: "",
    privacyPolicy: "",
    termsPolicy: "",
  };
  assert.equal(
    (
      await request(
        "/api/admin",
        "PATCH",
        { type: "settings", settings },
        cookie,
      )
    ).status,
    200,
  );
  assert.equal(settingsWrites, 1);
  assert.equal((await request("/api/notifications", "POST")).status, 401);
  assert.equal((await request("/api/notifications")).status, 401);
  assert.equal(
    (await request("/api/auth", "DELETE", undefined, cookie)).status,
    200,
  );
  assert.ok(revoked.has("staff-test-token"));
  assert.equal(
    (await request("/api/admin", "GET", undefined, cookie)).status,
    401,
  );
  console.log(
    "PASS: production admin auth, customer/staff isolation, forged/expired sessions, non-staff rejection, secure cookies, cache control, origin checks, mutation validation, authorized settings save, notification access and logout revocation (loopback fake service).",
  );
} finally {
  if (child.exitCode === null) {
    child.kill();
    await once(child, "exit");
  }
  api.closeAllConnections();
  await new Promise((resolve) => api.close(resolve));
}
