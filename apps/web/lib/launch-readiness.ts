import {
  validateProduct,
  validateSettings,
  type Product,
  type StoreSettings,
} from "@saffron/core";
import { emailReadyForLaunch } from "./email-settings.ts";
export function publicSiteOrigin(value: string | undefined) {
  try {
    const u = new URL(value || "");
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      !["", "/"].includes(u.pathname)
    )
      return null;
    if (
      u.hostname === "localhost" ||
      u.hostname.endsWith(".local") ||
      u.hostname.endsWith(".localhost") ||
      !u.hostname.includes(".") ||
      /^[\d.]+$/.test(u.hostname) ||
      u.hostname.includes(":")
    )
      return null;
    return u.origin;
  } catch {
    return null;
  }
}
export function launchReadiness(
  products: Product[],
  settings: StoreSettings,
  env: NodeJS.ProcessEnv = process.env,
  local = false,
) {
  const validProducts = products.filter((p) => {
    try {
      validateProduct(p);
      return p.published !== false && p.approved === true;
    } catch {
      return false;
    }
  });
  let businessReady = true;
  try {
    validateSettings({ ...settings, checkoutEnabled: true });
  } catch {
    businessReady = false;
  }
  return [
    {
      id: "database",
      label: "Database",
      ready:
        !local &&
        !!env.SUPABASE_URL &&
        !!env.SUPABASE_SERVICE_ROLE_KEY &&
        !!env.SUPABASE_ANON_KEY,
      detail: "Use the connected Supabase database.",
    },
    {
      id: "products",
      label: "Product details",
      ready: validProducts.length > 0,
      detail:
        validProducts.length +
        " published, verified products. Approve supplier details before selling.",
    },
    {
      id: "business",
      label: "Delivery and policies",
      ready: businessReady,
      detail:
        "Complete support email, delivery estimate, returns, privacy and terms.",
    },
    {
      id: "website",
      label: "Live website",
      ready: !!publicSiteOrigin(env.SITE_URL),
      detail: "Publish the website and configure its HTTPS address.",
    },
    {
      id: "email",
      label: "Customer order emails",
      ready: emailReadyForLaunch(env),
      detail: env.EMAIL_TEST_RECIPIENT
        ? "Restricted to your test recipient until a sending domain is verified."
        : "Configure and test a verified sending domain.",
    },
    {
      id: "auth_email",
      label: "Account emails",
      ready: env.AUTH_EMAIL_READY === "true",
      detail:
        "Verify signup and password-reset delivery through Supabase SMTP.",
    },
    {
      id: "secrets",
      label: "Order tracking and scheduled tasks",
      ready:
        (env.ORDER_TRACKING_SECRET?.length || 0) >= 32 &&
        (env.CRON_SECRET?.length || 0) >= 32,
      detail:
        "Configure private server keys and activate the hosted operations schedule.",
    },
    {
      id: "checkout",
      label: "Checkout switch",
      ready: settings.checkoutEnabled,
      detail: "Enable ordering in Settings when fulfilment is ready.",
    },
    {
      id: "approval",
      label: "Launch approval",
      ready: env.LAUNCH_APPROVED === "true",
      detail:
        "Approve the launch after hosted checkout, email and recovery tests.",
    },
  ];
}
