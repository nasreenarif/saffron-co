import { mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalStaffStore } from "../apps/web/lib/local-staff.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = await mkdtemp(path.join(os.tmpdir(), "saffron-browser-"));
const email = "staff@example.com",
  password = "Test-" + randomUUID();
try {
  await createLocalStaffStore(
    path.join(directory, "staff-accounts.json"),
  ).setup(email, password);
  const child = spawn(
    process.execPath,
    [
      path.join(root, "node_modules/@playwright/test/cli.js"),
      "test",
      ...process.argv.slice(2),
    ],
    {
      cwd: root,
      windowsHide: true,
      stdio: "inherit",
      env: {
        ...process.env,
        SAFFRON_BROWSER_TEST: "true",
        SAFFRON_DATA_DIR: directory,
        TEST_BASE_URL: "http://127.0.0.1:3111",
        TEST_STAFF_EMAIL: email,
        TEST_STAFF_PASSWORD: password,
      },
    },
  );
  const [code] = await once(child, "exit");
  process.exitCode = code ?? 1;
} finally {
  const resolved = path.resolve(directory);
  assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
  assert.ok(path.basename(resolved).startsWith("saffron-browser-"));
  await rm(resolved, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}
