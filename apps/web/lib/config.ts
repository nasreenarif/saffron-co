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
    !!process.env.WHATSAPP_ACTION_SECRET &&
    process.env.WHATSAPP_ACTION_SECRET.length >= 32 &&
    !!process.env.RESEND_API_KEY &&
    !!process.env.EMAIL_FROM &&
    !!process.env.META_WHATSAPP_ACCESS_TOKEN &&
    !!process.env.META_WHATSAPP_PHONE_NUMBER_ID &&
    !!process.env.META_WHATSAPP_APP_SECRET &&
    !!process.env.META_WHATSAPP_VERIFY_TOKEN &&
    !!process.env.META_WHATSAPP_CONFIRM_TEMPLATE &&
    /^v\d+\.\d+$/.test(process.env.META_WHATSAPP_GRAPH_API_VERSION || "")
  );
}
