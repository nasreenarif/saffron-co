import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalStaffStore } from "../apps/web/lib/local-staff.ts";

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error(
    "Run npm run setup:admin in your own interactive terminal. Passwords cannot be supplied as command arguments.",
  );
  process.exit(1);
}
if (process.env.NODE_ENV === "production")
  throw new Error(
    "This command only sets up local development staff. Use Supabase for production staff.",
  );
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const store = createLocalStaffStore(
  path.join(root, "apps/web/.data/staff-accounts.json"),
);
let hidden = false;
const output = new Writable({
  write(chunk, encoding, done) {
    if (!hidden) process.stdout.write(chunk, encoding);
    done();
  },
});
const prompt = createInterface({
  input: process.stdin,
  output,
  terminal: true,
});
const secret = async (label) => {
  process.stdout.write(label);
  hidden = true;
  try {
    return await prompt.question("");
  } finally {
    hidden = false;
    process.stdout.write("\n");
  }
};
try {
  const replace = process.argv.includes("--reset");
  if (
    replace &&
    (await prompt.question(
      "Replace the local staff account and revoke all its sessions? Type RESET: ",
    )) !== "RESET"
  )
    throw new Error("Account left unchanged.");
  const email = await prompt.question("Staff email: ");
  const password = await secret(
    "New staff password (12–128 characters, hidden): ",
  );
  const confirmation = await secret("Confirm password (hidden): ");
  if (password !== confirmation)
    throw new Error("Passwords did not match. Account left unchanged.");
  await store.setup(email, password, replace);
  console.log(
    "Local staff account saved. Sign in at http://localhost:3100/login. Your password was not printed or saved in Git.",
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  prompt.close();
}
