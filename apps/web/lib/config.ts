import { publicSiteOrigin } from "./launch-readiness.ts";
import { emailReadyForLaunch } from "./email-settings.ts";

export const isLocal = () =>
  process.env.NODE_ENV !== "production" &&
  process.env.SAFFRON_DEMO_MODE === "true";
export const hasDatabase = () =>
  !!(
    process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.SUPABASE_ANON_KEY
  );
export function siteOrigin() {
  return (process.env.SITE_URL || "http://127.0.0.1:3100").replace(/\/$/, "");
}
export function launchConfigured() {
  return (
    hasDatabase() &&
    process.env.LAUNCH_APPROVED === "true" &&
    !!process.env.ORDER_TRACKING_SECRET &&
    emailReadyForLaunch() &&
    !!publicSiteOrigin(process.env.SITE_URL) &&
    process.env.AUTH_EMAIL_READY === "true"
  );
}
