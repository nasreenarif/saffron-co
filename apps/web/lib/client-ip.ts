import { isIP } from "node:net";

// Use the hosting proxy's own header. Never let a visitor override Netlify's
// address with an unrelated provider header or a supplied X-Forwarded-For.
export function clientIp(
  headers: Headers,
  env: NodeJS.ProcessEnv = process.env,
) {
  if (env.TRUSTED_PROXY === "netlify" || env.NETLIFY === "true") {
    const ip = headers.get("x-nf-client-connection-ip")?.trim();
    return ip && isIP(ip) ? ip : "unknown";
  }
  return (
    headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}
