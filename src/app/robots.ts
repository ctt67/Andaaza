import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/auth/", "/me", "/vs/", "/l/", "/api/", "/unsubscribe"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
