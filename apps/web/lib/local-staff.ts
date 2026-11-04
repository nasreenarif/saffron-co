import { promises as fs } from "node:fs";
import path from "node:path";
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

type Owner = { id: string; email: string; salt: string; hash: string };
type Data = {
  owner: Owner | null;
  sessions: { hash: string; userId: string; expires: number }[];
};
export class StaffAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const passwordHash = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });

// The CLI and isolated tests use an explicit filename. Web routes only call
// this store after checking isLocal(); production always uses Supabase staff.
export function createLocalStaffStore(filename: string) {
  let queue: Promise<unknown> = Promise.resolve();
  async function read(): Promise<Data> {
    try {
      return JSON.parse(await fs.readFile(filename, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return { owner: null, sessions: [] };
      throw error;
    }
  }
  async function transaction<T>(change: (data: Data) => Promise<T> | T) {
    const result = queue.then(async () => {
      const data = await read();
      data.sessions = data.sessions.filter(
        (session) => session.expires > Date.now(),
      );
      const value = await change(data);
      await fs.mkdir(path.dirname(filename), { recursive: true });
      const temporary = filename + "." + randomUUID() + ".tmp";
      try {
        await fs.writeFile(temporary, JSON.stringify(data), {
          mode: 0o600,
          flag: "wx",
        });
        await fs.rename(temporary, filename);
      } finally {
        await fs.rm(temporary, { force: true });
      }
      return value;
    });
    queue = result.catch(() => {});
    return result;
  }
  return {
    async setup(email: string, password: string, replace = false) {
      email = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
        throw new StaffAuthError("Enter a valid staff email address.", 400);
      if (password.length < 12 || password.length > 128)
        throw new StaffAuthError(
          "Use a password between 12 and 128 characters.",
          400,
        );
      return transaction(async (data) => {
        if (data.owner && !replace)
          throw new StaffAuthError(
            "A local staff account already exists. Use --reset to replace it deliberately.",
            409,
          );
        const salt = randomBytes(16).toString("hex");
        const owner = {
          id: randomUUID(),
          email,
          salt,
          hash: (await passwordHash(password, salt)).toString("hex"),
        };
        data.owner = owner;
        data.sessions = [];
        return { id: owner.id, email: owner.email };
      });
    },
    async signIn(email: string, password: string) {
      return transaction(async (data) => {
        if (!data.owner)
          throw new StaffAuthError(
            "Staff sign-in has not been set up. Contact the store owner.",
            503,
          );
        const owner = data.owner;
        const actual = await passwordHash(password, owner.salt);
        const matches = timingSafeEqual(Buffer.from(owner.hash, "hex"), actual);
        if (email.trim().toLowerCase() !== owner.email || !matches)
          throw new StaffAuthError("Email or password is incorrect.", 401);
        const token = randomBytes(32).toString("hex");
        data.sessions = data.sessions.slice(-9);
        data.sessions.push({
          hash: digest(token),
          userId: owner.id,
          expires: Date.now() + 3600000,
        });
        return token;
      });
    },
    async sessionUser(token: string) {
      if (!/^[a-f0-9]{64}$/.test(token)) return null;
      await queue;
      const data = await read();
      const session = data.sessions.find(
        (session) =>
          session.hash === digest(token) && session.expires > Date.now(),
      );
      return session && session.userId === data.owner?.id
        ? data.owner.id
        : null;
    },
    async signOut(token: string) {
      await transaction((data) => {
        data.sessions = data.sessions.filter(
          (session) => session.hash !== digest(token),
        );
      });
    },
  };
}

export const localStaff = createLocalStaffStore(
  path.join(
    process.env.SAFFRON_DATA_DIR || path.join(process.cwd(), ".data"),
    "staff-accounts.json",
  ),
);
