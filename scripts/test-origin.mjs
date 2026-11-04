import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedRequestOrigin } from "../apps/web/lib/request-origin.ts";

const local = { required: true, localDevelopment: true };
const production = { required: true, localDevelopment: false };
test("local accounts accept equivalent loopback origins on the same port", () => {
  for (const expected of [
    "http://127.0.0.1:3100",
    "http://localhost:3100",
    "http://[::1]:3100",
  ])
    for (const actual of [
      "http://127.0.0.1:3100",
      "http://localhost:3100",
      "http://[::1]:3100",
    ])
      assert.equal(allowedRequestOrigin(actual, expected, local), true);
});
test("local exception rejects unrelated sites, other ports, changed schemes and malformed origins", () => {
  for (const origin of [
    null,
    "",
    "null",
    "http://localhost:3101",
    "https://localhost:3100",
    "http://localhost.evil.example:3100",
    "http://127.0.0.1.evil.example:3100",
    "https://unrelated.example",
    "http://localhost:3100/",
    "http://user:pass@localhost:3100",
    "http://localhost:3100?x=1",
    "http://localhost:3100#x",
    "not a URL",
  ])
    assert.equal(
      allowedRequestOrigin(origin, "http://127.0.0.1:3100", local),
      false,
      String(origin),
    );
  assert.equal(
    allowedRequestOrigin(
      "http://localhost:3100",
      "https://saffron.example",
      local,
    ),
    false,
  );
});
test("production still requires the exact configured origin, including on loopback", () => {
  assert.equal(
    allowedRequestOrigin(
      "https://saffron.example",
      "https://saffron.example",
      production,
    ),
    true,
  );
  for (const origin of [
    "https://www.saffron.example",
    "http://saffron.example",
    "https://saffron.example.evil.example",
    "http://localhost:3100",
  ])
    assert.equal(
      allowedRequestOrigin(origin, "https://saffron.example", production),
      false,
    );
  assert.equal(
    allowedRequestOrigin(
      "http://localhost:3100",
      "http://127.0.0.1:3100",
      production,
    ),
    false,
  );
});
test("originless native clients remain allowed only on routes that do not require Origin", () => {
  assert.equal(
    allowedRequestOrigin(null, "https://saffron.example", {
      ...production,
      required: false,
    }),
    true,
  );
  assert.equal(
    allowedRequestOrigin(null, "https://saffron.example", production),
    false,
  );
  assert.equal(
    allowedRequestOrigin("null", "https://saffron.example", {
      ...production,
      required: false,
    }),
    false,
  );
});

test("Netlify rate limits use the trusted connection address, ignoring spoofed forwarding headers", async () => {
  const { clientIp } = await import("../apps/web/lib/client-ip.ts");
  const headers = new Headers({
    "x-nf-client-connection-ip": "203.0.113.7",
    "x-vercel-forwarded-for": "198.51.100.2",
    "x-forwarded-for": "198.51.100.3",
  });
  assert.equal(clientIp(headers, { TRUSTED_PROXY: "netlify" }), "203.0.113.7");
  assert.equal(clientIp(headers, { NETLIFY: "true" }), "203.0.113.7");
  for (const invalid of ["not-an-ip", "203.0.113.7, 198.51.100.3", "1234"]) {
    headers.set("x-nf-client-connection-ip", invalid);
    assert.equal(clientIp(headers, { TRUSTED_PROXY: "netlify" }), "unknown");
  }
  headers.delete("x-nf-client-connection-ip");
  assert.equal(clientIp(headers, { TRUSTED_PROXY: "netlify" }), "unknown");
  headers.set("x-nf-client-connection-ip", "2001:db8::7");
  assert.equal(clientIp(headers, { TRUSTED_PROXY: "netlify" }), "2001:db8::7");
  assert.equal(clientIp(headers, {}), "198.51.100.2");
});
