// Private, one-use setup. Keys never enter command history, browser URLs or logs.
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";
import { deliverOrderEmail } from "../apps/web/lib/order-email.ts";
import { readEmailConfig } from "../apps/web/lib/email-settings.ts";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(root, "apps/web/.env.local");
const token = randomBytes(24).toString("hex");
const jobId = "saffron-setup-" + randomUUID();
let origin = "",
  saved = false,
  busy = false,
  accepted,
  acceptedKeyHash;
const page = (content) =>
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Saffron Co. email setup</title><style>body{font:17px system-ui;max-width:680px;margin:40px auto;padding:24px;color:#393b2e;background:#fffdf7}h1{font:38px Georgia;color:#9f4e2e}label{display:block;margin:24px 0}input{display:block;width:100%;box-sizing:border-box;padding:12px;margin-top:8px;font:inherit}button{background:#9f4e2e;color:white;padding:14px 20px;border:0;border-radius:6px;font:inherit}small{display:block;margin-top:8px;line-height:1.5}p{line-height:1.6}</style>' +
  content +
  "</html>";
const success = page(
  "<h1>Email testing connected</h1><p>Resend accepted the Saffron Co. order-confirmation preview. Check your inbox and spam folder to confirm receipt.</p><p>No order was created. Only your configured test address can receive order emails. Public checkout stays closed.</p><p>The API key is saved privately on this computer and is not included in GitHub. Authentication emails are configured separately in Supabase.</p>",
);
const server = http.createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  // Keep same-origin form POSTs identifiable. no-referrer makes navigation
  // submissions send Origin: null, which the CSRF check correctly rejects.
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  if (
    !origin ||
    req.headers.host !== new URL(origin).host ||
    req.url !== "/" + token
  ) {
    res.writeHead(404);
    return res.end();
  }
  if (req.method === "GET") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(
      saved
        ? success
        : page(
            '<h1>Connect email testing</h1><p>Use a Resend free account. Create a key with <strong>Sending access</strong>, then enter it below. Do not send the key in chat.</p><form method="post" autocomplete="off"><label>Resend account email<input name="email" type="email" required maxlength="254" autocomplete="off"><small>This must be the email used for your Resend account. No other recipient is allowed until you verify a domain.</small></label><label>Resend sending API key<input name="key" type="password" required autocomplete="off"><small>Saved only in the ignored local environment file.</small></label><button>Connect and send one test email</button></form><p>This sends a clearly marked preview using fictional order details. It does not place an order or enable public checkout.</p>',
          ),
    );
  }
  if (
    req.method !== "POST" ||
    req.headers.origin !== origin ||
    busy ||
    saved ||
    !req.headers["content-type"]?.startsWith(
      "application/x-www-form-urlencoded",
    )
  ) {
    res.writeHead(403);
    return res.end("Request not allowed.");
  }
  busy = true;
  try {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 8000) throw new Error("Request too large.");
    }
    const form = new URLSearchParams(raw);
    const email = form.get("email")?.trim().toLowerCase();
    const key = form.get("key")?.trim();
    if (
      !key ||
      !/^re_[a-zA-Z0-9_-]{10,}$/.test(key) ||
      !email ||
      email.length > 254 ||
      /[\s"'\\$]/.test(email)
    )
      throw new Error(
        "Enter your Resend account email and a valid sending API key.",
      );
    const config = readEmailConfig({
      RESEND_API_KEY: key,
      EMAIL_FROM: "Saffron Co. <onboarding@resend.dev>",
      EMAIL_TEST_RECIPIENT: email,
    });
    let env = await readFile(envFile, "utf8");
    if (
      accepted &&
      (accepted.email !== email ||
        acceptedKeyHash !== createHash("sha256").update(key).digest("hex"))
    )
      throw new Error(
        "A test was already accepted. Restart setup to use a different address.",
      );
    if (!accepted) {
      try {
        const providerId = await deliverOrderEmail(config, {
          id: jobId,
          event: "confirmation",
          preview: true,
          trackingUrl: "http://localhost:3100/account",
          order: {
            reference: "SC-EMAIL-PREVIEW",
            delivery: {
              name: "Email preview recipient",
              email,
              phone: "03000000000",
              country: "PK",
              address: "12 Example Street",
              city: "Lahore",
              region: "Punjab",
              postalCode: "54000",
            },
            subtotal_minor: 350000,
            shipping_minor: 25000,
            total_minor: 375000,
            order_items: [
              {
                product_name: "Face wash",
                quantity: 1,
                unit_price_minor: 150000,
              },
              {
                product_name: "Face serum",
                quantity: 1,
                unit_price_minor: 200000,
              },
            ],
          },
        });
        if (!providerId) throw new Error("No message ID returned.");
        accepted = { email, providerId, acceptedAt: new Date().toISOString() };
        acceptedKeyHash = createHash("sha256").update(key).digest("hex");
      } catch {
        throw new Error(
          "Resend could not accept the test. Check the key, confirm the recipient matches your Resend account, and check your free-plan sending limit. Nothing was saved.",
        );
      }
    }
    // Keep the first pre-connection backup; all .env variants are gitignored.
    await copyFile(
      envFile,
      envFile + ".pre-resend",
      fsConstants.COPYFILE_EXCL,
    ).catch((e) => {
      if (e.code !== "EEXIST") throw e;
    });
    const values = {
      RESEND_API_KEY: key,
      EMAIL_FROM: config.from,
      EMAIL_TEST_RECIPIENT: email,
      LAUNCH_APPROVED: "false",
    };
    for (const [name, value] of Object.entries(values)) {
      const pattern = new RegExp("^" + name + "=.*$", "m");
      const line = name + "=" + value;
      env = pattern.test(env)
        ? env.replace(pattern, () => line)
        : env + "\n" + line;
    }
    await writeFile(envFile, env, { mode: 0o600 });
    saved = true;
    await mkdir(path.join(root, "artifacts"), { recursive: true });
    await writeFile(
      path.join(root, "artifacts/resend-test.json"),
      JSON.stringify(accepted, null, 2),
      { mode: 0o600 },
    );
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(success);
    console.log(
      "Resend test accepted and local configuration saved. No secrets logged.",
    );
  } catch (error) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    // Only the explicit safe validation messages are shown; no provider body or keys.
    const safe =
      error instanceof Error &&
      /^(Enter |Configure |The Resend |A test |Resend could|Request too)/.test(
        error.message,
      );
    res.end(
      safe
        ? error.message
        : "Could not finish local setup. Check the local environment file and retry; credentials were not displayed.",
    );
  } finally {
    busy = false;
  }
});
import { constants as fsConstants } from "node:fs";
server.listen(0, "127.0.0.1", () => {
  origin = "http://127.0.0.1:" + server.address().port;
  console.log("Private email setup: " + origin + "/" + token);
});
setTimeout(() => server.close(), 30 * 60 * 1000).unref();
