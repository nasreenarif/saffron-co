import "server-only";
import { cookies } from "next/headers";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { isLocal } from "./config";
import { HttpError } from "./security";
import { supabase } from "./supabase";
import {
  getRemoteSession,
  requireRemoteAccess,
  remoteSignIn,
  remoteSignUp,
  remoteSignOut,
  remoteStatus,
} from "./remote-auth";
import { validateCustomer, type Customer } from "@saffron/core";
const scrypt = promisify(scryptCallback);
type User = { id: string; email: string; name: string };
type LocalUser = User & { salt: string; hash: string; address?: Customer };
type LocalData = {
  users: LocalUser[];
  sessions: { hash: string; userId: string; expires: number }[];
};
const filename = path.join(
  process.env.SAFFRON_DATA_DIR || path.join(process.cwd(), ".data"),
  "customer-accounts.json",
);
let queue: Promise<unknown> = Promise.resolve();
async function read(): Promise<LocalData> {
  try {
    return JSON.parse(await fs.readFile(filename, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT")
      return { users: [], sessions: [] };
    throw e;
  }
}
async function transaction<T>(fn: (data: LocalData) => Promise<T> | T) {
  if (!isLocal()) throw new Error("Local accounts are disabled.");
  const operation = queue.then(async () => {
    const d = await read();
    d.sessions = d.sessions.filter((s) => s.expires > Date.now());
    const result = await fn(d);
    await fs.mkdir(path.dirname(filename), { recursive: true });
    await fs.writeFile(filename + ".tmp", JSON.stringify(d));
    await fs.rename(filename + ".tmp", filename);
    return result;
  });
  queue = operation.catch(() => {});
  return operation;
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name });
async function sessionCookie(token: string, seconds = 3600) {
  (await cookies()).set("saffron_customer", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: seconds,
  });
}
export async function customerUser(): Promise<User | null> {
  const token = (await cookies()).get("saffron_customer")?.value;
  if (!token) return null;
  if (isLocal()) {
    await queue;
    const d = await read();
    const session = d.sessions.find(
      (s) => s.hash === digest(token) && s.expires > Date.now(),
    );
    const user = d.users.find((u) => u.id === session?.userId);
    return user ? publicUser(user) : null;
  }
  const session = await getRemoteSession("customer");
  if (!session) return null;
  const { user } = requireRemoteAccess(session);
  return {
    id: user.id,
    email: user.email,
    name: user.user_metadata?.name || "",
  };
}
export async function customerSignIn(input: {
  action: string;
  email: string;
  password: string;
  name?: string;
}) {
  const email =
      typeof input.email === "string" ? input.email.trim().toLowerCase() : "",
    password = input.password;
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    typeof password !== "string" ||
    password.length < 10 ||
    password.length > 128
  )
    throw new HttpError(
      "Use a valid email and a password between 10 and 128 characters.",
      400,
    );
  const signup = input.action === "signup";
  if (!signup && input.action !== "signin")
    throw new HttpError("Invalid account action.", 400);
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (signup && (name.length < 2 || name.length > 80))
    throw new HttpError("Enter your full name.", 400);
  if (isLocal()) {
    const token = randomBytes(32).toString("hex");
    const user = await transaction(async (d) => {
      let u = d.users.find((u) => u.email === email);
      if (signup) {
        if (u)
          throw new HttpError(
            "Unable to create an account with these details. Try signing in.",
            400,
          );
        const salt = randomBytes(16).toString("hex");
        const hash = ((await scrypt(password, salt, 64)) as Buffer).toString(
          "hex",
        );
        u = { id: randomUUID(), email, name, salt, hash };
        d.users.push(u);
      } else {
        const actual = (await scrypt(
          password,
          u?.salt || "nonexistent-account-salt",
          64,
        )) as Buffer;
        if (!u || !timingSafeEqual(Buffer.from(u.hash, "hex"), actual))
          throw new HttpError("Email or password is incorrect.", 401);
      }
      d.sessions.push({
        hash: digest(token),
        userId: u!.id,
        expires: Date.now() + 3600000,
      });
      return publicUser(u!);
    });
    await sessionCookie(token);
    return { user, local: true };
  }
  if (signup) return remoteSignUp(input);
  const session = await remoteSignIn("customer", email, password);
  return {
    ...remoteStatus(session),
    user: session.mfaRequired
      ? null
      : publicUser({
          id: session.user.id,
          email: session.user.email,
          name: session.user.user_metadata?.name || "",
        }),
  };
}
export async function customerSignOut() {
  if (!isLocal()) return remoteSignOut("customer");
  const jar = await cookies();
  const token = jar.get("saffron_customer")?.value;
  jar.delete("saffron_customer");
  if (!token) return;
  await transaction((d) => {
    d.sessions = d.sessions.filter((s) => s.hash !== digest(token));
  });
}
export async function customerProfile(user: User) {
  if (isLocal()) {
    await queue;
    return (await read()).users.find((u) => u.id === user.id)?.address || null;
  }
  const rows = await supabase<{ address: Customer }[]>(
    `/rest/v1/customer_profiles?user_id=eq.${user.id}&select=address`,
  );
  return rows[0]?.address || null;
}
export async function saveCustomerAddress(user: User, input: unknown) {
  const address = validateCustomer({ ...(input as object), email: user.email });
  if (isLocal())
    await transaction((d) => {
      const u = d.users.find((u) => u.id === user.id);
      if (!u) throw new HttpError("Sign in again.", 401);
      u.address = address;
    });
  else
    await supabase("/rest/v1/customer_profiles", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ user_id: user.id, address }),
    });
  return address;
}
export async function customerOrders(user: User) {
  if (isLocal()) {
    const { dashboard } = await import("./local-store");
    const d = await dashboard();
    return d.orders
      .filter((o) => o.customerId === user.id)
      .map((o) => ({
        reference: o.reference,
        status: o.status,
        total: o.total,
        createdAt: o.createdAt,
        carrier: o.carrier,
        trackingNumber: o.trackingNumber,
      }));
  }
  const rows = await supabase<
    {
      reference: string;
      status: string;
      total_minor: number;
      created_at: string;
      carrier: string;
      tracking_number: string;
    }[]
  >(
    `/rest/v1/orders?customer_id=eq.${user.id}&select=reference,status,total_minor,created_at,carrier,tracking_number&order=created_at.desc&limit=100`,
  );
  return rows.map((o) => ({
    reference: o.reference,
    status: o.status,
    total: o.total_minor,
    createdAt: o.created_at,
    carrier: o.carrier,
    trackingNumber: o.tracking_number,
  }));
}
