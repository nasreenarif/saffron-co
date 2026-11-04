import assert from "node:assert/strict";
import { test } from "node:test";
import { processNotificationJobs } from "../apps/web/lib/notification-worker.ts";
import { validCronAuthorization } from "../apps/web/lib/cron-auth.ts";
import {
  launchReadiness,
  publicSiteOrigin,
} from "../apps/web/lib/launch-readiness.ts";
import { defaultSettings, products } from "@saffron/core";
import { checkSite } from "./check-site.mjs";
const job = {
  id: "job-one",
  order_id: "order-one",
  event: "confirmation",
  attempts: 1,
};
const options = {
  config: { apiKey: "test-key", from: "orders@saffron.example" },
  origin: "https://saffron.example",
  trackingSecret: "test-secret",
  jobs: [job],
  now: () => 0,
  loadOrder: async () => ({
    idempotency_key: "order-key",
    reference: "SC-TEST",
  }),
  deliver: async () => "provider-id",
  complete: async () => true,
};
test("delivery acknowledgement persists provider id and private tracking", async () => {
  let saved;
  const result = await processNotificationJobs({
    ...options,
    deliver: async (_config, data) => {
      assert.equal(data.id, job.id);
      assert.match(
        data.trackingUrl,
        /^https:\/\/saffron\.example\/track#SC-TEST:[a-f0-9]{64}$/,
      );
      return "provider-id";
    },
    complete: async (_job, data) => {
      saved = data;
      return true;
    },
  });
  assert.deepEqual(result, { sent: 1, failed: 0, deferred: 0 });
  assert.equal(saved.provider_id, "provider-id");
});
test("provider failure backs off and stops after five attempts", async () => {
  const changes = [];
  const o = {
    ...options,
    deliver: async () => {
      throw new Error("provider body with private details");
    },
    complete: async (_job, data) => {
      changes.push(data);
      return true;
    },
  };
  assert.equal((await processNotificationJobs(o)).failed, 1);
  assert.equal(changes[0].locked_until, new Date(120000).toISOString());
  assert.equal(changes[0].last_error, "delivery_failed");
  await processNotificationJobs({ ...o, jobs: [{ ...job, attempts: 5 }] });
  assert.equal(changes[1].locked_until, null);
  assert.equal(changes[1].last_error, "attempts_exhausted");
});
test("successful provider send with failed database acknowledgement stays deferred", async () => {
  let calls = 0;
  const result = await processNotificationJobs({
    ...options,
    complete: async (_job, data) => {
      calls++;
      assert.equal(data.status, "sent");
      throw new Error("database offline");
    },
  });
  assert.deepEqual(result, { sent: 0, failed: 0, deferred: 1 });
  assert.equal(calls, 1);
  assert.equal(
    (await processNotificationJobs({ ...options, complete: async () => false }))
      .deferred,
    1,
  );
});
test("missing acknowledgement and missing orders are not counted as sent", async () => {
  assert.equal(
    (
      await processNotificationJobs({
        ...options,
        deliver: async () => undefined,
      })
    ).failed,
    1,
  );
  assert.equal(
    (
      await processNotificationJobs({
        ...options,
        loadOrder: async () => {
          throw new Error("missing");
        },
        complete: async () => {
          throw new Error("offline");
        },
      })
    ).deferred,
    1,
  );
});
test("cron authorization rejects malformed and multibyte values without throwing", () => {
  assert.equal(validCronAuthorization("Bearer secret", "secret"), true);
  for (const value of [
    null,
    "",
    "Bearer wrong",
    "Bearer secreé",
    "Bearer secret ",
    "bearer secret",
  ])
    assert.equal(validCronAuthorization(value, "secret"), false);
  assert.equal(validCronAuthorization("Bearer secret", undefined), false);
});
test("launch readiness reports missing inputs and rejects private or malformed origins", () => {
  for (const value of [
    "http://example.com",
    "https://localhost",
    "https://test.local",
    "https://127.0.0.1",
    "https://name:pass@example.com",
    "https://example.com/path",
    "https://example.com?x=1",
  ])
    assert.equal(publicSiteOrigin(value), null);
  assert.equal(
    publicSiteOrigin("https://shop.example.com/"),
    "https://shop.example.com",
  );
  const checks = launchReadiness(products, defaultSettings, {});
  for (const id of [
    "products",
    "business",
    "website",
    "email",
    "auth_email",
    "approval",
  ])
    assert.equal(checks.find((c) => c.id === id).ready, false);
  assert.ok(checks.every((c) => !JSON.stringify(c).includes("apiKey")));
});
test("hosted operations fail visibly for unhealthy sites or deferred email and reject redirects", async () => {
  const env = {
    SAFFRON_SITE_URL: "https://shop.example.com",
    CRON_SECRET: "a".repeat(32),
  };
  let calls = 0;
  const transport = async (url, init) => {
    calls++;
    assert.equal(init.redirect, "error");
    if (url.endsWith("/health")) {
      assert.equal(init.headers, undefined);
      return Response.json({ status: "ok" });
    }
    assert.equal(init.headers.Authorization, "Bearer " + env.CRON_SECRET);
    return Response.json({ sent: 2, failed: 0, deferred: 0 });
  };
  assert.deepEqual(await checkSite(env, transport), { status: "ok", sent: 2 });
  assert.equal(calls, 2);
  await assert.rejects(
    checkSite(env, async () =>
      Response.json({ status: "unavailable" }, { status: 503 }),
    ),
    /health check failed/,
  );
  await assert.rejects(
    checkSite(env, async (url) =>
      Response.json(
        url.endsWith("/health")
          ? { status: "ok" }
          : { sent: 0, failed: 0, deferred: 1 },
      ),
    ),
    /attention/,
  );
  await assert.rejects(
    checkSite(
      { ...env, SAFFRON_SITE_URL: "http://shop.example.com" },
      transport,
    ),
    /HTTPS/,
  );
});

test("operations report exhausted queue jobs even when no message was claimed", async () => {
  await assert.rejects(
    checkSite(
      {
        SAFFRON_SITE_URL: "https://shop.example.com",
        CRON_SECRET: "a".repeat(32),
      },
      async (url) =>
        Response.json(
          url.endsWith("/health")
            ? { status: "ok" }
            : { sent: 0, failed: 0, deferred: 0, needsReview: true },
        ),
    ),
    /attention/,
  );
});

test("host deadline defers unfinished email jobs without overwriting delivery state", async () => {
  const controller = new AbortController();
  const jobs = [job, { ...job, id: "job-two" }, { ...job, id: "job-three" }];
  let loaded = 0,
    delivered = 0,
    completed = 0;
  const result = await processNotificationJobs({
    ...options,
    jobs,
    signal: controller.signal,
    loadOrder: async () => {
      loaded++;
      return { idempotency_key: "key", reference: "SC-TEST" };
    },
    deliver: async (_config, _job, _transport, signal) => {
      delivered++;
      assert.equal(signal, controller.signal);
      controller.abort();
      signal.throwIfAborted();
    },
    complete: async () => {
      completed++;
      return true;
    },
  });
  assert.deepEqual(result, { sent: 0, failed: 0, deferred: 3 });
  assert.equal(loaded, 1);
  assert.equal(delivered, 1);
  assert.equal(completed, 0);
});

test("an expired email invocation never loads orders or sends mail", async () => {
  const result = await processNotificationJobs({
    ...options,
    signal: AbortSignal.abort(),
    loadOrder: async () => {
      assert.fail("must not load");
    },
    deliver: async () => {
      assert.fail("must not send");
    },
    complete: async () => {
      assert.fail("must not modify");
    },
  });
  assert.deepEqual(result, { sent: 0, failed: 0, deferred: 1 });
});
