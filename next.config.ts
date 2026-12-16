import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ship the receipt fonts with the serverless functions that draw receipt images.
  outputFileTracingIncludes: {
    "/p/[id]/opengraph-image": ["./assets/fonts/**"],
    "/p/[id]/opengraph-image/route": ["./assets/fonts/**"],
    "/opengraph-image": ["./assets/fonts/**"],
    "/icon": ["./assets/fonts/**"],
    "/apple-icon": ["./assets/fonts/**"],
    "/**/*": ["./assets/fonts/**"],
  },
  // The production vercel.app address sends visitors to the real domain. Done here, not in
  // middleware, so cached pages don't pay for a middleware run on every visit.
  async redirects() {
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    if (process.env.VERCEL_ENV !== "production" || !site || site.includes("vercel.app") || !site.includes(".")) return [];
    return [
      {
        source: "/:path*",
        has: [{ type: "host" as const, value: "(?<h>.*\\.vercel\\.app)" }],
        destination: `${site.replace(/\/$/, "")}/:path*`,
        permanent: true,
      },
    ];
  },
  // Promo images are shared with partner pages, so let other sites load them.
  async headers() {
    return [{ source: "/promo/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }];
  },
};

export default nextConfig;
