// One-use, loopback-only setup form. Never serves saved credentials.
// Run manually with: node scripts/connect-supabase.mjs
import http from "node:http";
import { randomBytes } from "node:crypto";
import { readFile, writeFile, readdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(root, "apps/web/.env.local");
const token = randomBytes(24).toString("hex");
const escape = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const migrations = (await readdir(path.join(root, "supabase/migrations")))
  .filter((n) => /^\d+.*\.sql$/.test(n))
  .sort();
let sql =
  "begin;\ncreate schema if not exists supabase_migrations;\ncreate table if not exists supabase_migrations.schema_migrations(version text primary key, statements text[], name text);\nalter table supabase_migrations.schema_migrations enable row level security;\nrevoke all on supabase_migrations.schema_migrations from public,anon,authenticated;\n";
for (const file of migrations) {
  sql += await readFile(path.join(root, "supabase/migrations", file), "utf8");
  const [version, ...name] = file.replace(/\.sql$/, "").split("_");
  sql += `\ninsert into supabase_migrations.schema_migrations(version,name) values('${version}','${name.join("_")}');\n`;
}
sql += await readFile(path.join(root, "supabase/seed.sql"), "utf8");
sql += "\ncommit;\nselect count(*) as product_count from public.products;";
let origin = "",
  saved = false;
const server = http.createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
  );
  if (req.headers.host !== new URL(origin).host || req.url !== `/${token}`) {
    res.writeHead(404);
    return res.end();
  }
  if (req.method === "GET") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(
      `<!doctype html><title>Saffron Co. database setup</title><style>body{font:17px system-ui;max-width:780px;margin:50px auto;padding:20px}label{display:block;margin:20px 0}input,textarea{display:block;width:100%;padding:10px;box-sizing:border-box}button{padding:14px}textarea{height:220px}</style><h1>Saffron Co. database setup</h1><p>Private setup on this computer. Use the free saffron-co project only. Credentials are saved in the ignored apps/web/.env.local file and are never shown again.</p><h2>1. Database migration</h2><p>Run this migration once in the new, empty project's SQL Editor. It creates protected tables and an unapproved starter catalog. Checkout stays closed.</p><label>Database migration SQL<textarea readonly>${escape(sql)}</textarea></label><h2>2. Connect the app</h2><form method="post" autocomplete="off"><label>Project URL<input name="url" required type="url" value="https://eshccrozasnkdhyluccu.supabase.co"></label><label>Publishable or anon key<input name="anon" required type="password" autocomplete="off"></label><label>Secret or service role key<input name="service" required type="password" autocomplete="off"></label><button>Validate and connect database</button></form>`,
    );
  }
  if (req.method !== "POST" || req.headers.origin !== origin || saved) {
    res.writeHead(403);
    return res.end("Request not allowed.");
  }
  try {
    let raw = "";
    for await (const c of req) {
      raw += c;
      if (raw.length > 16000) throw new Error("Request too large.");
    }
    const form = new URLSearchParams(raw),
      url = form.get("url")?.trim().replace(/\/$/, ""),
      anon = form.get("anon")?.trim(),
      service = form.get("service")?.trim();
    if (
      url !== "https://eshccrozasnkdhyluccu.supabase.co" ||
      !anon ||
      !service ||
      [anon, service].some((s) => /[\s"'\r\n]/.test(s))
    )
      throw new Error("Check the project URL and keys.");
    const auth = await fetch(url + "/auth/v1/settings", {
      headers: { apikey: anon },
      signal: AbortSignal.timeout(10000),
    });
    if (!auth.ok) throw new Error("The public API key could not be validated.");
    const settings = await auth.json();
    if (settings.mailer_autoconfirm)
      throw new Error(
        "Enable email confirmation in Supabase before connecting.",
      );
    const db = await fetch(
      url + "/rest/v1/app_sessions?select=session_id&limit=0",
      {
        headers: {
          apikey: service,
          ...(!service.startsWith("sb_secret_")
            ? { Authorization: "Bearer " + service }
            : {}),
        },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!db.ok)
      throw new Error(
        "Check the secret key and run all database migrations first.",
      );
    let env = await readFile(envFile, "utf8");
    await copyFile(envFile, envFile + ".pre-supabase");
    const values = {
      SUPABASE_URL: url,
      SUPABASE_ANON_KEY: anon,
      SUPABASE_SERVICE_ROLE_KEY: service,
      SAFFRON_DEMO_MODE: "false",
      LAUNCH_APPROVED: "false",
      SITE_URL: "http://localhost:3100",
    };
    for (const key of ["ORDER_TRACKING_SECRET", "CRON_SECRET"])
      if (!new RegExp("^" + key + "=.+", "m").test(env))
        values[key] = randomBytes(32).toString("hex");
    for (const [key, value] of Object.entries(values)) {
      const regex = new RegExp("^" + key + "=.*$", "m");
      env = regex.test(env)
        ? env.replace(regex, key + "=" + value)
        : env + "\n" + key + "=" + value;
    }
    await writeFile(envFile, env, { mode: 0o600 });
    saved = true;
    res.setHeader("Content-Type", "text/html");
    res.end(
      "<h1>Database connected</h1><p>Keys were validated and saved locally. Email confirmation is enabled. Restart the app and test the live account flows. Checkout remains closed.</p>",
    );
    console.log(
      "Database configuration validated and saved. No secrets logged.",
    );
  } catch (e) {
    res.writeHead(400, { "Content-Type": "text/plain" });
    res.end(e instanceof Error ? e.message : "Setup failed.");
  }
});
server.listen(0, "127.0.0.1", () => {
  origin = `http://127.0.0.1:${server.address().port}`;
  console.log("Private setup form: " + origin + "/" + token);
});
setTimeout(() => server.close(), 30 * 60 * 1000).unref();
