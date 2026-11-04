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
import { isLocal, hasDatabase, siteOrigin } from "./config";
import { HttpError } from "./security";
import { supabase } from "./supabase";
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
  if (!hasDatabase()) return null;
  try {
    const user = await supabase<{
      id: string;
      email: string;
      email_confirmed_at?: string;
      user_metadata?: { name?: string };
    }>("/auth/v1/user", {}, token);
    if (!user.email_confirmed_at) return null;
    return {
      id: user.id,
      email: user.email,
      name: user.user_metadata?.name || "",
    };
  } catch {
    return null;
  }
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
  const name = (input.name || "").trim();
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
  if (!hasDatabase())
    throw new HttpError(
      "Customer accounts will be available when the store launches.",
      503,
    );
  const endpoint = signup
    ? `signup?redirect_to=${encodeURIComponent(siteOrigin() + "/account?confirmed=1")}`
    : "token?grant_type=password";
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/${endpoint}`, {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      password,
      ...(signup ? { data: { name } } : {}),
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok)
    throw new HttpError(
      signup
        ? "Unable to create an account. Try signing in or try again later."
        : "Email or password is incorrect, or your email is not verified.",
      400,
    );
  const data = await r.json();
  if (signup && !data.access_token)
    return {
      message: "Check your email to verify your account, then sign in.",
    };
  if (!data.user?.email_confirmed_at)
    throw new HttpError("Please verify your email before signing in.", 401);
  await sessionCookie(
    data.access_token,
    Math.min(data.expires_in || 3600, 3600),
  );
  return {
    user: publicUser({
      id: data.user.id,
      email: data.user.email,
      name: data.user.user_metadata?.name || "",
    }),
  };
}
export async function customerSignOut() {
  const jar = await cookies();
  const token = jar.get("saffron_customer")?.value;
  jar.delete("saffron_customer");
  if (!token) return;
  if (isLocal())
    await transaction((d) => {
      d.sessions = d.sessions.filter((s) => s.hash !== digest(token));
    });
  else
    await supabase("/auth/v1/logout", { method: "POST" }, token).catch(
      () => {},
    );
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
