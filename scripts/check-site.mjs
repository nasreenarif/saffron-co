import { pathToFileURL } from "node:url";
// No credential-bearing redirects, response-body logging or public secret values.
export async function checkSite(env = process.env, transport = fetch) {
  const url = new URL(env.SAFFRON_SITE_URL || "");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["", "/"].includes(url.pathname)
  )
    throw new Error("Configure a valid HTTPS site origin.");
  if (!env.CRON_SECRET || env.CRON_SECRET.length < 32)
    throw new Error("Configure the private scheduler key.");
  const health = await transport(url.origin + "/api/health", {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!health.ok || (await health.json()).status !== "ok")
    throw new Error("Website health check failed.");
  const response = await transport(url.origin + "/api/notifications", {
    headers: { Authorization: "Bearer " + env.CRON_SECRET },
    redirect: "error",
    signal: AbortSignal.timeout(150000),
  });
  if (!response.ok)
    throw new Error(
      "Notification processing failed (HTTP " + response.status + ").",
    );
  const result = await response.json();
  if (
    ![result.sent, result.failed, result.deferred].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  )
    throw new Error("Invalid notification result.");
  if (result.failed || result.deferred || result.needsReview)
    throw new Error(
      "Email delivery needs attention. Review the private dashboard and provider log.",
    );
  return { status: "ok", sent: result.sent };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  checkSite()
    .then((result) => console.log(JSON.stringify(result)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
