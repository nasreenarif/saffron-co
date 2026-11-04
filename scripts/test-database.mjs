import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
process.on("uncaughtException", (error) => {
  console.error(error.message, error.where || "");
  process.exit(1);
});
await db.exec(
  "create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$; create function auth.jwt() returns jsonb language sql as $$select coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb$$;",
);
for (const file of [
  "0001_store_foundation.sql",
  "0002_commerce_operations.sql",
  "0003_customer_accounts.sql",
  "0004_admin_write_guards.sql",
  "0005_verified_sessions_and_mfa.sql",
  "0006_notification_reliability.sql",
])
  await db.exec(
    (await readFile("supabase/migrations/" + file, "utf8")).replace(
      "create extension if not exists pgcrypto;",
      "",
    ),
  );
const actor = "11111111-1111-4111-8111-111111111111",
  id = "22222222-2222-4222-8222-222222222222";
await db.query("insert into auth.users values ($1)", [actor]);
await db.exec(
  "insert into categories(slug,name) values('face-wash','Face wash'),('serum','Serum');",
);
await db.exec(await readFile("supabase/seed.sql", "utf8"));
assert.equal(
  (
    await db.query(
      "select count(*)::int as n from products where metadata->>'approved'='false'",
    )
  ).rows[0].n,
  6,
);
const product = {
  id,
  slug: "test-cleanser",
  name: "Test cleanser",
  description: "Test description",
  category: "Face wash",
  price: 145000,
  stock: 3,
  size: "120 ml",
  ingredients: "Verified test text",
  directions: "Verified test text",
  warnings: "Verified test text",
  published: true,
  approved: true,
};
await db.query("select save_product($1,$2)", [product, actor]);
await db.exec(
  `update store_settings set value=value||'{"checkoutEnabled":true}'::jsonb;`,
);
const customer = {
  name: "Test Customer",
  email: "test@example.com",
  phone: "03001234567",
  address: "123 Fictional Street",
  city: "Lahore",
};
const args = [
  customer,
  [{ productId: id, quantity: 2 }],
  "test-checkout-key-123",
  "fingerprint-a",
  "tracking-a",
  315000,
];
const place = async (a) =>
  (await db.query("select place_cod_order($1,$2,$3,$4,$5,$6) as result", a))
    .rows[0].result;
const first = await place(args);
assert.equal(first.total, 315000);
assert.deepEqual(await place(args), first);
assert.equal(
  (await db.query("select stock from variants where id=$1", [id])).rows[0]
    .stock,
  1,
);
await assert.rejects(() =>
  place([...args.slice(0, 3), "different", "tracking-a", 315000]),
);
await assert.rejects(() =>
  place([
    customer,
    [{ productId: id, quantity: 2 }],
    "test-checkout-key-456",
    "fingerprint-b",
    "tracking-b",
    315000,
  ]),
);
await assert.rejects(() =>
  place([
    customer,
    [{ productId: id, quantity: 1 }],
    "test-checkout-price-change",
    "fingerprint-price",
    "tracking-price",
    1,
  ]),
);
assert.equal(
  (await db.query("select stock from variants where id=$1", [id])).rows[0]
    .stock,
  1,
);
const order = (
  await db.query("select id from orders where reference=$1", [first.reference])
).rows[0];
await assert.rejects(() =>
  db.query("select change_order_status($1,$2,$3,$4,$5)", [
    order.id,
    "delivered",
    "",
    "",
    actor,
  ]),
);
for (let i = 0; i < 2; i++)
  await db.query("select change_order_status($1,$2,$3,$4,$5)", [
    order.id,
    "cancelled",
    "",
    "",
    actor,
  ]);
assert.equal(
  (await db.query("select stock from variants where id=$1", [id])).rows[0]
    .stock,
  3,
);
await assert.rejects(
  () =>
    db.query("select save_product($1,$2)", [
      { ...product, expectedStock: 1 },
      actor,
    ]),
  /stock changed/i,
);
await assert.rejects(
  () => db.query("select save_product($1,$2)", [product, actor]),
  /out of date/i,
);
await db.query("select save_product($1,$2)", [
  { ...product, expectedStock: 3, stock: 3, name: "Updated cleanser" },
  actor,
]);
assert.equal(
  (await db.query("select name from products where slug='test-cleanser'"))
    .rows[0].name,
  "Updated cleanser",
);
assert.equal(
  (
    await db.query(
      "select has_function_privilege('anon','public.place_cod_order(jsonb,jsonb,text,text,text,bigint)','execute') as allowed",
    )
  ).rows[0].allowed,
  false,
);
assert.equal(
  (
    await db.query(
      "select has_function_privilege('authenticated','public.save_product(jsonb,uuid)','execute') as allowed",
    )
  ).rows[0].allowed,
  false,
);
const jobs = (await db.query("select * from claim_notifications()")).rows;
assert.equal(jobs.length, 2);
assert.ok(jobs.some((job) => job.event === "confirmation"));
assert.equal(
  (await db.query("select * from claim_notifications()")).rows.length,
  0,
);
await db.exec(
  "update products set metadata=metadata||'{\"approved\":false}'::jsonb;",
);
await assert.rejects(() =>
  place([
    customer,
    [{ productId: id, quantity: 1 }],
    "test-checkout-key-789",
    "fingerprint-c",
    "tracking-c",
    170000,
  ]),
);
// Exercise the remaining admin order transitions and null dispatch guards.
await db.exec(
  "update products set metadata=metadata||'{\"approved\":true}'::jsonb;",
);
const second = await place([
  customer,
  [{ productId: id, quantity: 1 }],
  "admin-dispatch-test",
  "fingerprint-dispatch",
  "tracking-dispatch",
  170000,
]);
const secondId = (
  await db.query("select id from orders where reference=$1", [second.reference])
).rows[0].id;
const status = (value, carrier = "", tracking = "") =>
  db.query("select change_order_status($1,$2,$3,$4,$5)", [
    secondId,
    value,
    carrier,
    tracking,
    actor,
  ]);
await assert.rejects(() => status(null), /valid status/);
await status("confirmed");
await assert.rejects(() => status("dispatched", null, null), /courier/);
await assert.rejects(() => status("dispatched", " ", " "), /courier/);
await assert.rejects(
  () => status("dispatched", "x".repeat(101), "TRACK"),
  /too long/,
);
await status("dispatched", " Test Courier ", " TRACK-123 ");
await status("delivered");
await status("delivered");
await assert.rejects(() => status("cancelled"), /not available/);
const dispatched = (
  await db.query("select carrier,tracking_number from orders where id=$1", [
    secondId,
  ])
).rows[0];
assert.deepEqual(dispatched, {
  carrier: "Test Courier",
  tracking_number: "TRACK-123",
});
assert.equal(
  (
    await db.query(
      "select count(*)::int as n from notification_jobs where order_id=$1",
      [secondId],
    )
  ).rows[0].n,
  4,
);
assert.equal(
  (await db.query("select stock from variants where id=$1", [id])).rows[0]
    .stock,
  2,
);
// Test the RLS authorization boundary, including provider-issued tokens that
// have not been registered by the application, partial MFA and recovery sessions.
const sid = "33333333-3333-4333-8333-333333333333";
await db.query("select set_config('test.uid',$1,false)", [actor]);
await db.query("select set_config('test.jwt',$1,false)", [
  JSON.stringify({ session_id: sid, aal: "aal1" }),
]);
const active = async () =>
  (await db.query("select app_session_active() as ok")).rows[0].ok;
assert.equal(await active(), false);
await db.query(
  "insert into app_sessions(session_id,user_id,expires_at,mfa_required) values($1,$2,now()+interval '1 hour',true)",
  [sid, actor],
);
await db.exec("set role authenticated");
await assert.rejects(
  () => db.query("select * from app_sessions"),
  /permission denied/,
);
await db.exec("reset role");
assert.equal(await active(), false);
await db.query("select set_config('test.jwt',$1,false)", [
  JSON.stringify({ session_id: sid, aal: "aal2" }),
]);
assert.equal(await active(), true);
await db.query(
  "insert into staff(user_id,role) values($1,'owner') on conflict do nothing",
  [actor],
);
assert.equal((await db.query("select is_staff() as ok")).rows[0].ok, true);
await db.exec("update app_sessions set purpose='recovery'");
assert.equal(await active(), false);
assert.equal((await db.query("select is_staff() as ok")).rows[0].ok, false);
await db.exec("update app_sessions set purpose='normal', revoked_at=now()");
assert.equal(await active(), false);
await db.exec(
  "update app_sessions set revoked_at=null, expires_at=now()-interval '1 second'",
);
assert.equal(await active(), false);
// Notification leases, backoff, test-recipient isolation and retry expiry.
assert.equal(
  (
    await db.query(
      "select has_function_privilege('authenticated','public.claim_notifications(text)','execute') as ok",
    )
  ).rows[0].ok,
  false,
);
await db.exec("update notification_jobs set status='sent', locked_until=null");
const retryId = jobs[0].id;
await db.query(
  "update notification_jobs set status='failed',attempts=1,first_attempt_at=now(),locked_until=now()+interval '2 minutes' where id=$1",
  [retryId],
);
assert.equal(
  (await db.query("select * from claim_notifications()")).rows.length,
  0,
);
await db.query(
  "update notification_jobs set locked_until=now()-interval '1 second' where id=$1",
  [retryId],
);
assert.equal(
  (
    await db.query(
      "select * from claim_notifications('someone-else@example.com')",
    )
  ).rows.length,
  0,
);
const retry = (await db.query("select * from claim_notifications()")).rows;
assert.equal(retry.length, 1);
assert.equal(retry[0].attempts, 2);
const stale = await db.query(
  "update notification_jobs set status='sent' where id=$1 and status='processing' and attempts=1 returning id",
  [retryId],
);
assert.equal(stale.rows.length, 0);
await db.query(
  "update notification_jobs set attempts=5,locked_until=now()-interval '1 second' where id=$1",
  [retryId],
);
assert.equal(
  (await db.query("select * from claim_notifications()")).rows.length,
  0,
);
assert.equal(
  (
    await db.query(
      "select status,last_error from notification_jobs where id=$1",
      [retryId],
    )
  ).rows[0].last_error,
  "attempts_exhausted",
);
await db.query(
  "update notification_jobs set attempts=2,first_attempt_at=now()-interval '24 hours',locked_until=null where id=$1",
  [retryId],
);
assert.equal(
  (await db.query("select * from claim_notifications()")).rows.length,
  0,
);
assert.equal(
  (
    await db.query("select last_error from notification_jobs where id=$1", [
      retryId,
    ])
  ).rows[0].last_error,
  "retry_window_expired",
);
await db.close();
console.log(
  "PASS: production schema, atomic orders, idempotency, stock restoration, product updates, approval gate, restricted RPC grants, and exclusive notification claims.",
);
