import type { MetadataRoute } from "next";
import { storefront } from "@/lib/store";
import { publicSiteOrigin } from "@/lib/launch-readiness";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = publicSiteOrigin(process.env.SITE_URL);
  if (!origin || process.env.LAUNCH_APPROVED !== "true") return [];
  const data = await storefront();
  if (data.mode !== "live") return [];
  return [
    "",
    "/shop",
    "/about",
    "/help",
    "/policies",
    ...data.products
      .filter((p) => p.published !== false && p.approved)
      .map((p) => "/products/" + encodeURIComponent(p.slug)),
  ].map((route) => ({ url: origin + route }));
}
