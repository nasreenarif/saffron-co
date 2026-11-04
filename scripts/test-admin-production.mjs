// Runs the real production Next server against a loopback-only fake auth/database service.
// No hosted credentials, customer data or messages are used.
import { randomUUID } from "node:crypto";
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
const revoked = new Set(),
  tokens = new Map(),
  sessions = new Map(),
  challenges = new Map(),
  usedCodes = new Set();
const users = new Map([
  [
    "staff@example.com",
    {
      id: staffId,
      email: "staff@example.com",
      email_confirmed_at: new Date().toISOString(),
      factors: [],
    },
  ],
  [
    "customer@example.com",
    {
      id: outsiderId,
      email: "customer@example.com",
      email_confirmed_at: new Date().toISOString(),
      factors: [],
    },
  ],
  [
    "unverified@example.com",
    { id: randomUUID(), email: "unverified@example.com", factors: [] },
  ],
]);
function issue(
  user,
  aal = "aal1",
  session_id = randomUUID(),
  expiresIn = 3600,
) {
  const claims = {
    sub: user.id,
    session_id,
    amr: [{ method: "password" }],
    exp: Math.floor(Date.now() / 1000) + expiresIn,
    aal,
  };
  const token =
    Buffer.from("{}").toString("base64url") +
    "." +
    Buffer.from(JSON.stringify(claims)).toString("base64url") +
    ".fixture";
  tokens.set(token, { user, claims });
  return { access_token: token, user, expires_in: 3600 };
}
let staffRoleEnabled = true;
let databaseHealthy = true;
let settingsWrites = 0,
  passwordWrites = 0,
  failMail = false,
  failLogout = false;
const api = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost"),
    chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length
    ? JSON.parse(Buffer.concat(chunks).toString())
    : {};
  const token = req.headers.authorization?.replace(/^Bearer /, ""),
    identity = tokens.get(token);
  const reply = (data, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (url.pathname === "/auth/v1/token") {
    const user = users.get(body.email);
    if (!user || body.password !== "fictional-test-password")
      return reply({ error_code: "invalid_credentials" }, 400);
    if (!user.email_confirmed_at)
      return reply({ error_code: "email_not_confirmed" }, 400);
    return reply(issue(user));
  }
  if (url.pathname === "/auth/v1/signup") return reply({ id: randomUUID() });
  if (["/auth/v1/resend", "/auth/v1/recover"].includes(url.pathname))
    return failMail
      ? reply({ error_code: "over_email_send_rate_limit" }, 429)
      : reply({});
  if (url.pathname === "/auth/v1/verify") {
    const key = body.email + body.type + body.token;
    if (body.token !== "123456" || usedCodes.has(key))
      return reply({ error_code: "otp_expired" }, 403);
    const user = users.get(body.email);
    if (!user) return reply({}, 400);
    usedCodes.add(key);
    user.email_confirmed_at = new Date().toISOString();
    return reply(issue(user));
  }
  if (url.pathname === "/auth/v1/user") {
    if (!identity || revoked.has(token)) return reply({}, 401);
    if (req.method === "PUT") {
      passwordWrites++;
      return reply(identity.user);
    }
    return reply(identity.user);
  }
  if (url.pathname.startsWith("/auth/v1/factors")) {
    if (!identity || revoked.has(token)) return reply({}, 401);
    const id = url.pathname.split("/")[4],
      user = identity.user;
    if (url.pathname === "/auth/v1/factors") {
      const factor = {
        id: randomUUID(),
        factor_type: "totp",
        status: "unverified",
        friendly_name: body.friendly_name,
      };
      user.factors.push(factor);
      return reply({
        id: factor.id,
        totp: {
          qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>',
          secret: "TESTONLY",
        },
      });
    }
    const factor = user.factors.find((f) => f.id === id);
    if (!factor) return reply({}, 404);
    if (url.pathname.endsWith("/challenge")) {
      const challenge = randomUUID();
      challenges.set(challenge, { id, token });
      return reply({ id: challenge });
    }
    if (url.pathname.endsWith("/verify")) {
      const c = challenges.get(body.challenge_id);
      if (!c || c.id !== id || c.token !== token || body.code !== "654321")
        return reply({ error_code: "mfa_verification_failed" }, 422);
      challenges.delete(body.challenge_id);
      factor.status = "verified";
      return reply(issue(user, "aal2", identity.claims.session_id));
    }
    if (req.method === "DELETE") {
      user.factors = user.factors.filter((f) => f.id !== id);
      return reply({ id });
    }
  }
  if (url.pathname === "/auth/v1/logout") {
    if (failLogout) return reply({}, 503);
    revoked.add(token);
    return reply({});
  }
  if (url.pathname === "/rest/v1/app_sessions") {
    if (req.headers.apikey !== "test-service-key") return reply({}, 403);
    if (req.method === "POST") {
      if (sessions.has(body.session_id)) return reply({}, 409);
      sessions.set(body.session_id, body);
      return reply(null, 201);
    }
    const found = [...sessions.values()].filter((row) =>
      [...url.searchParams].every(
        ([key, value]) =>
          key === "select" ||
          (value === "is.null"
            ? row[key] === null
            : value === "eq." + row[key]),
      ),
    );
    if (req.method === "PATCH")
      for (const row of found) Object.assign(row, body);
    return reply(found);
  }
  if (url.pathname === "/rest/v1/staff")
    return reply(
      staffRoleEnabled && url.searchParams.get("user_id") === "eq." + staffId
        ? [{ user_id: staffId }]
        : [],
    );
  if (
    url.pathname === "/rest/v1/store_settings" &&
    url.searchParams.get("select") === "id"
  )
    return databaseHealthy ? reply([{ id: 1 }]) : reply({}, 503);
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
      "/rest/v1/customer_profiles",
    ].includes(url.pathname)
  )
    return reply([]);
  return reply({ error: "Unimplemented fixture endpoint" }, 404);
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
      EMAIL_TEST_RECIPIENT: "",
      AUTH_EMAIL_READY: "false",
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
    (
      await request(
        "/api/auth",
        "GET",
        undefined,
        "saffron_session=" +
          issue(users.get("staff@example.com"), "aal1", randomUUID(), -10)
            .access_token,
      )
    ).status,
    401,
  );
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
        "saffron_session=" +
          issue(users.get("customer@example.com")).access_token,
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await request("/api/auth", "POST", {
        email: "staff@example.com",
        password: "wrong-test-password",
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
  let cookie = setCookie.split(";")[0];
  const security = (scope, action, input = {}, session = cookie) =>
    request("/api/security", "POST", { scope, action, ...input }, session);
  assert.equal((await login.json()).mfaRequired, true);
  assert.equal(
    (await request("/api/admin", "GET", undefined, cookie)).status,
    403,
  );
  assert.equal(
    (await request("/api/admin", "PATCH", { type: "settings" }, cookie)).status,
    403,
  );
  assert.equal(
    (await request("/admin", "GET", undefined, cookie)).url.endsWith("/login"),
    true,
  );
  const factor = await (await security("staff", "enroll")).json();
  assert.ok(factor.id);
  assert.equal(
    (
      await security("staff", "verify_mfa", {
        factorId: randomUUID(),
        code: "654321",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await security("staff", "verify_mfa", {
        factorId: factor.id,
        code: "000000",
      })
    ).status,
    400,
  );
  const verified = await security("staff", "verify_mfa", {
    factorId: factor.id,
    code: "654321",
  });
  assert.equal(verified.status, 200);
  assert.equal((await verified.json()).mfaRequired, false);
  cookie = verified.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (await security("staff", "unenroll", { factorId: factor.id })).status,
    403,
  );
  assert.equal(
    (
      await security("staff", "update_password", {
        password: "new-test-password",
      })
    ).status,
    403,
  );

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
  const health = await request("/api/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });
  assert.match(health.headers.get("cache-control"), /no-store/);
  databaseHealthy = false;
  assert.equal((await request("/api/health")).status, 503);
  databaseHealthy = true;
  assert.equal(
    (
      await fetch(base + "/api/notifications", {
        headers: { authorization: "Bearer test-scheduler-secré" },
      })
    ).status,
    401,
  );
  staffRoleEnabled = false;
  assert.equal(
    (await request("/api/admin", "GET", undefined, cookie)).status,
    403,
  );
  assert.equal(
    (await request("/api/auth", "DELETE", undefined, cookie)).status,
    200,
  );
  staffRoleEnabled = true;
  assert.ok(revoked.has(cookie.split("=")[1]));
  assert.equal(
    (await request("/api/admin", "GET", undefined, cookie)).status,
    401,
  );
  assert.equal(
    (
      await security(
        "customer",
        "recovery_email_link",
        { accessToken: issue(users.get("customer@example.com")).access_token },
        "",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await security(
        "customer",
        "confirm_email_link",
        { accessToken: "forged" },
        "",
      )
    ).status,
    401,
  );
  // Remote customer registration must not grant a session before verification.
  const signup = await request("/api/customer", "POST", {
    action: "signup",
    email: "unverified@example.com",
    password: "fictional-test-password",
    name: "Test Person",
  });
  assert.equal(signup.status, 200);
  assert.equal(signup.headers.get("set-cookie"), null);
  assert.equal((await signup.json()).verificationRequired, true);
  const signCustomer = (email = "customer@example.com") =>
    request("/api/customer", "POST", {
      action: "signin",
      email,
      password: "fictional-test-password",
    });
  assert.equal((await signCustomer("unverified@example.com")).status, 403);
  assert.equal(
    (
      await security(
        "customer",
        "verify_email",
        { email: "unverified@example.com", code: "000000" },
        "",
      )
    ).status,
    400,
  );
  failMail = true;
  assert.equal(
    (
      await security(
        "customer",
        "resend_signup",
        { email: "unverified@example.com" },
        "",
      )
    ).status,
    429,
  );
  failMail = false;
  const confirmed = await security(
    "customer",
    "verify_email",
    { email: "unverified@example.com", code: "123456" },
    "",
  );
  assert.equal(confirmed.status, 200);
  assert.equal(
    (
      await security(
        "customer",
        "verify_email",
        { email: "unverified@example.com", code: "123456" },
        "",
      )
    ).status,
    400,
  );
  let customerCookie = (await signCustomer()).headers
    .get("set-cookie")
    .split(";")[0];
  const customerData = await request(
    "/api/customer",
    "GET",
    undefined,
    customerCookie,
  );
  assert.equal(customerData.status, 200);
  assert.equal((await customerData.json()).user.id, outsiderId);
  assert.equal(
    (await request("/api/admin", "GET", undefined, customerCookie)).status,
    401,
  );
  const customerFactor = await (
    await security("customer", "enroll", {}, customerCookie)
  ).json();
  const customerMfa = await security(
    "customer",
    "verify_mfa",
    { factorId: customerFactor.id, code: "654321" },
    customerCookie,
  );
  assert.equal(customerMfa.status, 200);
  customerCookie = customerMfa.headers.get("set-cookie").split(";")[0];
  const partial = await signCustomer();
  const partialCookie = partial.headers.get("set-cookie").split(";")[0];
  assert.equal((await partial.json()).mfaRequired, true);
  const partialData = await (
    await request("/api/customer", "GET", undefined, partialCookie)
  ).json();
  assert.equal(partialData.user, null);
  assert.equal(partialData.address, undefined);
  assert.equal(
    (await request("/api/customer", "PUT", {}, partialCookie)).status,
    403,
  );
  assert.equal(
    (
      await security(
        "customer",
        "unenroll",
        { factorId: customerFactor.id },
        partialCookie,
      )
    ).status,
    403,
  );
  // Password recovery is a limited session, including for staff; it cannot bypass MFA.
  const recovery = await security(
    "customer",
    "verify_reset",
    { email: "customer@example.com", code: "123456" },
    "",
  );
  assert.equal(recovery.status, 200);
  let recoveryCookie = recovery.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (
      await security(
        "customer",
        "update_password",
        { password: "new-test-password" },
        recoveryCookie,
      )
    ).status,
    403,
  );
  assert.equal(passwordWrites, 0);
  const recoveryMfa = await security(
    "customer",
    "verify_mfa",
    { factorId: customerFactor.id, code: "654321" },
    recoveryCookie,
  );
  assert.equal(recoveryMfa.status, 200);
  recoveryCookie = recoveryMfa.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (await request("/api/customer", "PUT", {}, recoveryCookie)).status,
    403,
  );
  assert.equal(
    (
      await security(
        "customer",
        "update_password",
        { password: "new-test-password" },
        recoveryCookie,
      )
    ).status,
    200,
  );
  assert.equal(passwordWrites, 1);
  assert.equal(
    (
      await (
        await request("/api/customer", "GET", undefined, customerCookie)
      ).json()
    ).user,
    null,
  );
  // Even a provider logout outage cannot revive a durably revoked app session.
  const again = await request("/api/auth", "POST", {
    email: "staff@example.com",
    password: "fictional-test-password",
  });
  const againCookie = again.headers.get("set-cookie").split(";")[0];
  failLogout = true;
  assert.equal(
    (await request("/api/auth", "DELETE", undefined, againCookie)).status,
    200,
  );
  assert.equal(
    (await request("/api/auth", "GET", undefined, againCookie)).status,
    401,
  );
  assert.equal(
    (
      await security(
        "staff",
        "verify_mfa",
        { factorId: factor.id, code: "654321" },
        againCookie,
      )
    ).status,
    401,
  );
  const malformed = await request("/api/security", "POST", null);
  assert.equal(malformed.status, 400);
  console.log(
    "PASS: remote email verification, expired/reused codes, mail throttling, required staff MFA, optional customer MFA, partial-session denial, recovery restrictions, durable revocation, production admin auth, customer/staff isolation, forged/expired sessions, non-staff rejection, secure cookies, cache control, origin checks, mutation validation, authorized settings save, notification access and logout revocation (loopback fake service).",
  );
} finally {
  if (child.exitCode === null) {
    child.kill();
    await once(child, "exit");
  }
  api.closeAllConnections();
  await new Promise((resolve) => api.close(resolve));
}
