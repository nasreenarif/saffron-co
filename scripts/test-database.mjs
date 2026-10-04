import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
process.on("uncaughtException", (error) => {
  console.error(error.message, error.where || "");
  process.exit(1);
});
await db.exec(
  "create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';",
);
for (const file of [
  "0001_store_foundation.sql",
  "0002_commerce_operations.sql",
  "0003_customer_accounts.sql",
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
await db.query("select save_product($1,$2)", [
  { ...product, stock: 3, name: "Updated cleanser" },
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
await db.close();
console.log(
  "PASS: production schema, atomic orders, idempotency, stock restoration, product updates, approval gate, restricted RPC grants, and exclusive notification claims.",
);
