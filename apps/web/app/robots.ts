import { launchConfigured, siteOrigin } from "@/lib/config";
import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return {
    sitemap: launchConfigured() ? siteOrigin() + "/sitemap.xml" : undefined,
    rules: launchConfigured()
      ? {
          userAgent: "*",
          allow: "/",
          disallow: [
            "/admin",
            "/api/",
            "/login",
            "/checkout",
            "/track",
            "/account",
          ],
        }
      : { userAgent: "*", disallow: "/" },
  };
}
