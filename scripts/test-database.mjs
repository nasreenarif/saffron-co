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
  "0003_customer_accounts_whatsapp.sql",
  "0004_customer_profiles_addresses.sql",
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
  whatsappUpdates: true,
};
const address = await db.query(
  "select save_customer_address($1,$2) as address",
  [
    actor,
    {
      label: "Home",
      recipientName: "Test Customer",
      phone: "03001234567",
      address: "123 Fictional Street",
      city: "Lahore",
      isDefault: false,
    },
  ],
);
const savedAddress = address.rows[0].address;
assert.equal(savedAddress.is_default, true);
assert.equal(savedAddress.phone, "+923001234567");
const workAddress = (
  await db.query("select save_customer_address($1,$2) as address", [
    actor,
    {
      label: "Work",
      recipientName: "Test Customer",
      phone: "+923001234567",
      address: "456 Fictional Avenue",
      city: "Karachi",
      isDefault: true,
    },
  ])
).rows[0].address;
assert.equal(workAddress.is_default, true);
assert.equal(
  (
    await db.query("select is_default from customer_addresses where id=$1", [
      savedAddress.id,
    ])
  ).rows[0].is_default,
  false,
);
await db.query("select delete_customer_address($1,$2)", [
  actor,
  workAddress.id,
]);
assert.equal(
  (
    await db.query("select is_default from customer_addresses where id=$1", [
      savedAddress.id,
    ])
  ).rows[0].is_default,
  true,
);
for (let index = 1; index < 10; index++)
  await db.query("select save_customer_address($1,$2)", [
    actor,
    {
      label: `Saved ${index}`,
      recipientName: "Test Customer",
      phone: "03001234567",
      address: `${index} Fictional Street`,
      city: "Lahore",
      isDefault: false,
    },
  ]);
assert.equal(
  (
    await db.query(
      "select count(*)::int as count from customer_addresses where customer_id=$1",
      [actor],
    )
  ).rows[0].count,
  10,
);
await assert.rejects(() =>
  db.query("select save_customer_address($1,$2)", [
    actor,
    {
      label: "Too many",
      recipientName: "Test Customer",
      phone: "03001234567",
      address: "789 Fictional Street",
      city: "Lahore",
      isDefault: false,
    },
  ]),
);
await assert.rejects(() =>
  db.query("select delete_customer_address($1,$2)", [
    "33333333-3333-4333-8333-333333333333",
    savedAddress.id,
  ]),
);
await assert.rejects(() =>
  db.query("select save_customer_address($1,$2)", [
    actor,
    {
      label: "",
      recipientName: "Test Customer",
      phone: "123",
      address: "short",
      city: "Lahore",
      isDefault: false,
    },
  ]),
);
const args = [
  customer,
  [{ productId: id, quantity: 2 }],
  "test-checkout-key-123",
  "fingerprint-a",
  "tracking-a",
  315000,
  actor,
];
const place = async (a) =>
  (await db.query("select place_cod_order($1,$2,$3,$4,$5,$6,$7) as result", a))
    .rows[0].result;
const first = await place(args);
assert.equal(first.total, 315000);
assert.deepEqual(await place(args), first);
assert.equal(
  (
    await db.query("select customer_id from orders where reference=$1", [
      first.reference,
    ])
  ).rows[0].customer_id,
  actor,
);
assert.equal(
  (await db.query("select stock from variants where id=$1", [id])).rows[0]
    .stock,
  1,
);
await db.query("update variants set stock=3 where id=$1", [id]);
const whatsappOrder = await place([
  customer,
  [{ productId: id, quantity: 1 }],
  "test-whatsapp-order-123",
  "fingerprint-whatsapp",
  "tracking-whatsapp",
  170000,
  actor,
]);
const whatsappOrderId = (
  await db.query("select id from orders where reference=$1", [
    whatsappOrder.reference,
  ])
).rows[0].id;
const confirmHash = "a".repeat(64);
const cancelHash = "b".repeat(64);
await db.query("select change_order_status_secure($1,$2,$3,$4,$5,$6,$7)", [
  whatsappOrderId,
  "confirmed",
  "",
  "",
  actor,
  confirmHash,
  cancelHash,
]);
const customerReply = (
  await db.query("select respond_to_order($1,$2,$3,$4,$5) as result", [
    "wamid.test.customer-confirmation",
    whatsappOrderId,
    "confirm",
    "923001234567",
    confirmHash,
  ])
).rows[0].result;
assert.equal(customerReply.response, "confirm");
const duplicateReply = (
  await db.query("select respond_to_order($1,$2,$3,$4,$5) as result", [
    "wamid.test.customer-confirmation",
    whatsappOrderId,
    "confirm",
    "923001234567",
    confirmHash,
  ])
).rows[0].result;
assert.equal(duplicateReply.duplicate, true);
assert.equal(
  (
    await db.query("select customer_response from orders where id=$1", [
      whatsappOrderId,
    ])
  ).rows[0].customer_response,
  "confirmed",
);
const cancelOrder = await place([
  customer,
  [{ productId: id, quantity: 1 }],
  "test-whatsapp-cancel-123",
  "fingerprint-whatsapp-cancel",
  "tracking-whatsapp-cancel",
  170000,
  actor,
]);
const cancelOrderId = (
  await db.query("select id from orders where reference=$1", [
    cancelOrder.reference,
  ])
).rows[0].id;
await db.query("select change_order_status_secure($1,$2,$3,$4,$5,$6,$7)", [
  cancelOrderId,
  "confirmed",
  "",
  "",
  actor,
  confirmHash,
  cancelHash,
]);
await db.query("select respond_to_order($1,$2,$3,$4,$5)", [
  "wamid.test.customer-cancellation",
  cancelOrderId,
  "cancel",
  "923001234567",
  cancelHash,
]);
assert.equal(
  (await db.query("select status from orders where id=$1", [cancelOrderId]))
    .rows[0].status,
  "cancelled",
);
assert.equal(
  (await db.query("select stock from variants where id=$1", [id])).rows[0]
    .stock,
  2,
);
await db.query("select respond_to_order($1,$2,$3,$4,$5)", [
  "wamid.test.customer-cancellation-repeat",
  cancelOrderId,
  "cancel",
  "923001234567",
  cancelHash,
]);
assert.equal(
  (await db.query("select stock from variants where id=$1", [id])).rows[0]
    .stock,
  2,
);
await db.query("update variants set stock=1 where id=$1", [id]);
await assert.rejects(() =>
  place([...args.slice(0, 3), "different", "tracking-a", 315000, actor]),
);
await assert.rejects(() =>
  place([
    customer,
    [{ productId: id, quantity: 2 }],
    "test-checkout-key-456",
    "fingerprint-b",
    "tracking-b",
    315000,
    actor,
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
    actor,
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
      "select has_function_privilege('anon','public.place_cod_order(jsonb,jsonb,text,text,text,bigint,uuid)','execute') as allowed",
    )
  ).rows[0].allowed,
  false,
);
assert.equal(
  (
    await db.query(
      "select has_function_privilege('anon','public.respond_to_order(text,uuid,text,text,text)','execute') as allowed",
    )
  ).rows[0].allowed,
  false,
);
assert.equal(
  (
    await db.query(
      "select has_function_privilege('authenticated','public.change_order_status_secure(uuid,text,text,text,uuid,text,text)','execute') as allowed",
    )
  ).rows[0].allowed,
  false,
);
assert.equal(
  (
    await db.query(
      "select has_table_privilege('anon','public.whatsapp_inbound_events','select') as allowed",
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
assert.equal(jobs.length, 6);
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
    actor,
  ]),
);
await db.close();
console.log(
  "PASS: production schema, customer address ownership/defaulting, atomic orders, idempotency, stock restoration, product updates, approval gate, restricted RPC grants, and exclusive notification claims.",
);
