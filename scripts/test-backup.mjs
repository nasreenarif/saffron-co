import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import os from "node:os";
import path from "node:path";
import {
  encryptBackup,
  decryptBackup,
  verifyBackup,
  databaseEnvironment,
} from "./backup-database.mjs";
const password = "a-private-test-passphrase-12345";
test("backup encryption hides content, authenticates every byte and rejects wrong keys", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "saffron-backup-test-"));
  try {
    const file = path.join(dir, "backup.scbackup");
    const plaintext = Buffer.from("PGDMP Fictional database records");
    await encryptBackup(
      Readable.from(plaintext),
      createWriteStream(file),
      password,
    );
    const restored = path.join(dir, "restored.dump");
    await decryptBackup(file, restored, password);
    assert.deepEqual(await readFile(restored), plaintext);
    await assert.rejects(decryptBackup(file, restored, password));
    assert.deepEqual(await readFile(restored), plaintext);
    const encrypted = await readFile(file);
    assert.equal(encrypted.includes(plaintext), false);
    assert.equal((await verifyBackup(file, password)).bytes, plaintext.length);
    await assert.rejects(verifyBackup(file, password + "wrong"));
    encrypted[40] ^= 1;
    await writeFile(file, encrypted);
    await assert.rejects(verifyBackup(file, password));
    await writeFile(file, encrypted.subarray(0, 30));
    await assert.rejects(verifyBackup(file, password), /Invalid/);
  } finally {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith("saffron-backup-test-"));
    await rm(dir, { recursive: true, force: true });
  }
});
test("backup requires a strong passphrase and keeps DB credentials in environment", async () => {
  await assert.rejects(verifyBackup("unused", "weak"), /passphrase/);
  const env = databaseEnvironment({
    SAFFRON_DATABASE_URL:
      "postgresql://owner:secret%40value@db.example.com:5432/postgres",
  });
  assert.equal(env.PGHOST, "db.example.com");
  assert.equal(env.PGPASSWORD, "secret@value");
  assert.equal(env.PGSSLMODE, "require");
  assert.throws(() =>
    databaseEnvironment({ SAFFRON_DATABASE_URL: "https://example.com" }),
  );
});
