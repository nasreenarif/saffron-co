// Encrypt pg_dump output in a stream; credentials never appear in arguments/logs.
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scrypt as derive,
} from "node:crypto";
import { promisify } from "node:util";
import { pipeline } from "node:stream/promises";
import { Writable } from "node:stream";
import { createReadStream, createWriteStream } from "node:fs";
import { open, mkdir, rename, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { pathToFileURL } from "node:url";
const scrypt = promisify(derive),
  MAGIC = Buffer.from("SCBACK01"),
  HEADER = 36,
  TAG = 16;
function checkPassword(password) {
  if (typeof password !== "string" || password.length < 20)
    throw new Error(
      "Set a backup encryption passphrase of at least 20 characters.",
    );
}
export async function encryptBackup(source, destination, password) {
  checkPassword(password);
  destination.on("error", () => {});
  const salt = randomBytes(16),
    iv = randomBytes(12),
    key = await scrypt(password, salt, 32);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const header = Buffer.concat([MAGIC, salt, iv]);
  cipher.setAAD(header);
  destination.write(header);
  await pipeline(source, cipher, destination, { end: false });
  destination.end(cipher.getAuthTag());
  await once(destination, "finish");
}
export async function verifyBackup(file, password) {
  checkPassword(password);
  const handle = await open(file, "r");
  let header, tag, size;
  try {
    size = (await handle.stat()).size;
    if (size < HEADER + TAG + 5) throw new Error("Invalid backup.");
    header = Buffer.alloc(HEADER);
    tag = Buffer.alloc(TAG);
    await handle.read(header, 0, HEADER, 0);
    await handle.read(tag, 0, TAG, size - TAG);
  } finally {
    await handle.close();
  }
  if (!header.subarray(0, 8).equals(MAGIC))
    throw new Error("Invalid backup format.");
  const key = await scrypt(password, header.subarray(8, 24), 32);
  const cipher = createDecipheriv("aes-256-gcm", key, header.subarray(24, 36));
  cipher.setAAD(header);
  cipher.setAuthTag(tag);
  let prefix = Buffer.alloc(0),
    bytes = 0;
  const sink = new Writable({
    write(chunk, _encoding, done) {
      bytes += chunk.length;
      if (prefix.length < 5)
        prefix = Buffer.concat([prefix, chunk]).subarray(0, 5);
      done();
    },
  });
  await pipeline(
    createReadStream(file, { start: HEADER, end: size - TAG - 1 }),
    cipher,
    sink,
  );
  if (prefix.toString() !== "PGDMP")
    throw new Error(
      "The decrypted content is not a custom PostgreSQL archive.",
    );
  return { bytes };
}
// Authenticate the complete archive before exporting any plaintext. Never overwrite.
export async function decryptBackup(file, destination, password) {
  await verifyBackup(file, password);
  const source = await open(file, "r");
  let output;
  try {
    const size = (await source.stat()).size,
      header = Buffer.alloc(HEADER),
      tag = Buffer.alloc(TAG);
    await source.read(header, 0, HEADER, 0);
    await source.read(tag, 0, TAG, size - TAG);
    const key = await scrypt(password, header.subarray(8, 24), 32);
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      header.subarray(24, 36),
    );
    decipher.setAAD(header);
    decipher.setAuthTag(tag);
    output = await open(destination, "wx", 0o600);
    await pipeline(
      createReadStream(file, { start: HEADER, end: size - TAG - 1 }),
      decipher,
      output.createWriteStream(),
    );
  } catch (error) {
    if (output) {
      await output.close();
      output = undefined;
      await unlink(destination).catch(() => {});
    }
    throw error;
  } finally {
    if (output) await output.close();
    await source.close();
  }
}
export function databaseEnvironment(env) {
  const url = new URL(env.SAFFRON_DATABASE_URL || "");
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.password
  )
    throw new Error(
      "Configure the direct or session-pooler PostgreSQL connection URL.",
    );
  return {
    ...env,
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)) || "postgres",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGSSLMODE: "require",
    PGCONNECT_TIMEOUT: "20",
    PGAPPNAME: "saffron-backup",
  };
}
async function backup() {
  const password = process.env.SAFFRON_BACKUP_PASSWORD;
  checkPassword(password);
  const env = databaseEnvironment(process.env);
  const directory = path.resolve(process.env.SAFFRON_BACKUP_DIR || "backups");
  await mkdir(directory, { recursive: true });
  const file = path.join(
    directory,
    "saffron-" +
      new Date().toISOString().replace(/[:.]/g, "-") +
      "-" +
      randomBytes(4).toString("hex") +
      ".scbackup",
  );
  const partial = file + ".partial";
  const child = spawn(
    process.env.PG_DUMP_PATH || "pg_dump",
    ["--format=custom", "--no-owner", "--no-privileges"],
    { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  // Provider errors may contain private connection details. Never log stderr.
  child.stderr.resume();
  const exit = once(child, "close").then(([code]) => {
    if (code !== 0)
      throw new Error(
        "Database export failed. Check the connection, privileges and pg_dump version.",
      );
  });
  try {
    await Promise.all([
      exit,
      encryptBackup(
        child.stdout,
        createWriteStream(partial, { flags: "wx", mode: 0o600 }),
        password,
      ),
    ]);
    await verifyBackup(partial, password);
    await rename(partial, file);
    console.log("Encrypted backup created and integrity verified: " + file);
  } catch {
    child.kill();
    await unlink(partial).catch(() => {});
    throw new Error(
      "Backup failed; no completed backup was saved. Check your connection, credentials and PostgreSQL client version.",
    );
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const command = process.argv[2];
  (async () => {
    if (command === "backup") await backup();
    else if (command === "verify" && process.argv[3]) {
      await verifyBackup(process.argv[3], process.env.SAFFRON_BACKUP_PASSWORD);
      console.log(
        "Backup encryption and archive signature verified. A restore drill is still required.",
      );
    } else if (command === "decrypt" && process.argv[3] && process.argv[4]) {
      await decryptBackup(
        process.argv[3],
        process.argv[4],
        process.env.SAFFRON_BACKUP_PASSWORD,
      );
      console.log(
        "Archive decrypted to the requested new file. Restore into a disposable test database first.",
      );
    } else
      throw new Error(
        "Usage: node scripts/backup-database.mjs backup | verify <encrypted-file> | decrypt <encrypted-file> <new-dump-file>",
      );
  })().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
