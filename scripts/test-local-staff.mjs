import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createLocalStaffStore } from "../apps/web/lib/local-staff.ts";

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "saffron-staff-"));
  t.after(async () => {
    assert.equal(
      path.dirname(path.resolve(directory)),
      path.resolve(os.tmpdir()),
    );
    assert.ok(path.basename(directory).startsWith("saffron-staff-"));
    await rm(directory, { recursive: true, force: true });
  });
  const filename = path.join(directory, "staff-accounts.json");
  return {
    filename,
    store: createLocalStaffStore(filename),
    email: "owner@example.com",
    password: "Test-" + randomUUID(),
  };
}
test("unconfigured staff denies login and every token", async (t) => {
  const { store } = await fixture(t);
  assert.equal(await store.sessionUser("a".repeat(64)), null);
  await assert.rejects(
    store.signIn("owner@example.com", "anything"),
    (error) => error.status === 503,
  );
});
test("setup validates input and refuses silent account replacement", async (t) => {
  const { store, email, password } = await fixture(t);
  await assert.rejects(store.setup("invalid", password), /valid staff email/);
  await assert.rejects(store.setup(email, "short"), /12 and 128/);
  await store.setup(email, password);
  await assert.rejects(
    store.setup("other@example.com", password),
    (error) => error.status === 409,
  );
});
test("passwords and session tokens are hashed; unknown, wrong and forged credentials fail", async (t) => {
  const { store, filename, email, password } = await fixture(t);
  const owner = await store.setup(email, password);
  for (const [address, secret] of [
    [email, "incorrect-password"],
    ["other@example.com", password],
  ])
    await assert.rejects(
      store.signIn(address, secret),
      (error) => error.status === 401,
    );
  const token = await store.signIn(" OWNER@example.com ", password);
  assert.equal(await store.sessionUser(token), owner.id);
  assert.equal(
    await createLocalStaffStore(filename).sessionUser(token),
    owner.id,
  );
  assert.equal(await store.sessionUser("a".repeat(64)), null);
  assert.equal(await store.sessionUser("forged-token"), null);
  const saved = await readFile(filename, "utf8");
  assert.ok(!saved.includes(password));
  assert.ok(!saved.includes(token));
  assert.equal(JSON.parse(saved).owner.hash.length, 128);
});
test("expiry and logout invalidate server-side sessions, including replay", async (t) => {
  const { store, filename, email, password } = await fixture(t);
  await store.setup(email, password);
  const token = await store.signIn(email, password);
  await store.signOut(token);
  assert.equal(await store.sessionUser(token), null);
  const expired = await store.signIn(email, password);
  const data = JSON.parse(await readFile(filename, "utf8"));
  data.sessions[0].expires = Date.now() - 1;
  await writeFile(filename, JSON.stringify(data));
  assert.equal(await store.sessionUser(expired), null);
});
test("explicit owner reset revokes old sessions and rejects the old password", async (t) => {
  const { store, email, password } = await fixture(t);
  await store.setup(email, password);
  const token = await store.signIn(email, password);
  const nextPassword = "Replacement-" + randomUUID();
  const nextOwner = await store.setup(email, nextPassword, true);
  assert.equal(await store.sessionUser(token), null);
  await assert.rejects(
    store.signIn(email, password),
    (error) => error.status === 401,
  );
  assert.equal(
    await store.sessionUser(await store.signIn(email, nextPassword)),
    nextOwner.id,
  );
});
test("concurrent sign-ins retain separate valid sessions and selective logout", async (t) => {
  const { store, email, password } = await fixture(t);
  const owner = await store.setup(email, password);
  const tokens = await Promise.all([
    store.signIn(email, password),
    store.signIn(email, password),
  ]);
  assert.notEqual(tokens[0], tokens[1]);
  await store.signOut(tokens[0]);
  assert.equal(await store.sessionUser(tokens[0]), null);
  assert.equal(await store.sessionUser(tokens[1]), owner.id);
});
