// Explicit opt-in integration test. Creates one disposable account in the
// configured project; generates verification links WITHOUT sending any email.
// Removes only that account and its cascading session/profile records in finally.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHmac } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
if (process.env.SAFFRON_LIVE_TEST !== "true")
  throw new Error(
    "Set SAFFRON_LIVE_TEST=true to run the disposable live account test.",
  );
const env = Object.fromEntries(
  (await readFile("apps/web/.env.local", "utf8"))
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
assert.equal(env.SUPABASE_URL, "https://eshccrozasnkdhyluccu.supabase.co");
assert.equal(env.SAFFRON_DEMO_MODE, "false");
const base = env.SITE_URL,
  password = "Disposable-" + randomUUID(),
  email = "saffron-security-" + randomUUID() + "@example.com";
let userId,
  cookie = "",
  factorSecret;
async function provider(
  path,
  method = "GET",
  body,
  key = env.SUPABASE_SERVICE_ROLE_KEY,
) {
  const r = await fetch(env.SUPABASE_URL + path, {
    method,
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(key.startsWith("eyJ") ? { Authorization: "Bearer " + key } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(
      `Provider ${path.split("?")[0]} failed (${r.status}; ${d.code || d.error_code || "unavailable"}).`,
    );
  return d;
}
async function app(path, method = "GET", body, current = cookie) {
  const r = await fetch(base + path, {
    method,
    headers: {
      Origin: base,
      "Content-Type": "application/json",
      Cookie: current,
      "x-forwarded-for": "live-test-" + email,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json();
  return {
    status: r.status,
    data: d,
    cookie: r.headers.get("set-cookie")?.split(";")[0],
  };
}
async function emailLinkToken(link) {
  const url = link.action_link || link.properties?.action_link;
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 303);
  const target = new URL(response.headers.get("location"));
  assert.equal(target.origin, base);
  const token = new URLSearchParams(target.hash.slice(1)).get("access_token");
  assert.ok(token);
  return token;
}
const security = (scope, action, input = {}, current = cookie) =>
  app("/api/security", "POST", { scope, action, ...input }, current);
function ok(response, label) {
  assert.equal(
    response.status,
    200,
    label + ": " + (response.data.error || response.status),
  );
  console.log("PASS: " + label);
  return response;
}
function totp(secret) {
  let bits = "";
  for (const c of secret.replace(/=+$/, "").toUpperCase())
    bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
      .indexOf(c)
      .toString(2)
      .padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hash = createHmac("sha1", Buffer.from(bytes)).update(counter).digest(),
    offset = hash[19] & 15;
  return ((hash.readUInt32BE(offset) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
try {
  const link = await provider("/auth/v1/admin/generate_link", "POST", {
    type: "signup",
    email,
    password,
    redirect_to: base + "/account/verify",
  });
  userId = link.id || link.user?.id;
  assert.ok(userId);
  const otp = link.email_otp || link.properties?.email_otp;
  assert.ok(otp);
  assert.equal(
    (await app("/api/customer", "POST", { action: "signin", email, password }))
      .status,
    403,
  );
  console.log("PASS: real unverified email cannot sign in");
  cookie = ok(
    await security("customer", "verify_email", { email, code: otp }),
    "real email OTP verification (generated without sending)",
  ).cookie;
  assert.equal(
    (await security("customer", "verify_email", { email, code: otp })).status,
    400,
  );
  console.log("PASS: used email code rejected");
  const signedIn = ok(
    await app("/api/customer"),
    "real verified customer session",
  );
  assert.equal(signedIn.data.user.id, userId);
  const address = {
    name: "Disposable Test",
    email,
    phone: "03001234567",
    country: "PK",
    address: "123 Fictional Test Street",
    city: "Lahore",
    region: "Punjab",
    postalCode: "54000",
    addressLine2: "",
  };
  ok(await app("/api/customer", "PUT", address), "real address save");
  assert.equal((await app("/api/customer")).data.address.city, "Lahore");
  console.log("PASS: saved address reads back from PostgreSQL");
  const confirmation = await provider("/auth/v1/admin/generate_link", "POST", {
    type: "magiclink",
    email,
    redirect_to: base + "/account/verify",
  });
  const confirmedLink = ok(
    await security(
      "customer",
      "confirm_email_link",
      { accessToken: await emailLinkToken(confirmation) },
      "",
    ),
    "real default email-link confirmation",
  );
  assert.equal(confirmedLink.cookie, undefined);
  await provider("/rest/v1/staff", "POST", { user_id: userId, role: "owner" });
  const staff = ok(
    await app("/api/auth", "POST", { email, password }),
    "real staff password sign-in",
  );
  cookie = staff.cookie;
  assert.equal(staff.data.mfaRequired, true);
  assert.equal((await app("/api/admin")).status, 403);
  const enrollment = ok(
    await security("staff", "enroll"),
    "real authenticator enrollment",
  );
  factorSecret = enrollment.data.secret;
  assert.equal(
    (
      await security("staff", "verify_mfa", {
        factorId: enrollment.data.id,
        code: "000000",
      })
    ).status,
    400,
  );
  const mfa = ok(
    await security("staff", "verify_mfa", {
      factorId: enrollment.data.id,
      code: totp(factorSecret),
    }),
    "real authenticator code verification",
  );
  cookie = mfa.cookie;
  assert.equal(mfa.data.mfaRequired, false);
  ok(await app("/api/admin"), "real MFA-protected admin access");
  assert.equal(
    (await security("staff", "unenroll", { factorId: enrollment.data.id }))
      .status,
    403,
  );
  console.log("PASS: staff cannot remove last authenticator");
  const oldCookie = cookie;
  ok(await app("/api/auth", "DELETE"), "real logout");
  assert.equal(
    (await app("/api/admin", "GET", undefined, oldCookie)).status,
    401,
  );
  console.log("PASS: real logged-out cookie cannot be replayed");
  const recovery = await provider("/auth/v1/admin/generate_link", "POST", {
    type: "recovery",
    email,
    redirect_to: base + "/account/recover?scope=staff",
  });
  cookie = ok(
    await security(
      "staff",
      "recovery_email_link",
      { accessToken: await emailLinkToken(recovery) },
      "",
    ),
    "real password recovery email link",
  ).cookie;
  assert.equal((await app("/api/admin")).status, 403);
  assert.equal(
    (
      await security("staff", "update_password", {
        password: "Updated-" + password,
      })
    ).status,
    403,
  );
  console.log("PASS: recovery cannot bypass staff MFA");
  await delay(31000 - (Date.now() % 30000));
  cookie = ok(
    await security("staff", "verify_mfa", {
      factorId: enrollment.data.id,
      code: totp(factorSecret),
    }),
    "real recovery authenticator verification",
  ).cookie;
  assert.equal((await app("/api/admin")).status, 403);
  ok(
    await security("staff", "update_password", {
      password: "Updated-" + password,
    }),
    "real password reset and session revocation",
  );
  assert.equal(
    (await app("/api/auth", "POST", { email, password }, "")).status,
    401,
  );
  console.log("PASS: old password rejected after reset");
  const finalLogin = ok(
    await app(
      "/api/auth",
      "POST",
      { email, password: "Updated-" + password },
      "",
    ),
    "real new-password sign-in",
  );
  assert.equal(finalLogin.data.mfaRequired, true);
  console.log(
    "Live account checks passed. No email delivery was attempted or certified.",
  );
} finally {
  factorSecret = undefined;
  if (userId) {
    await provider("/auth/v1/admin/users/" + userId, "DELETE");
    console.log("Removed the disposable live test account.");
  }
}
