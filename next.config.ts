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
  // Promo images are shared with partner pages, so let other sites load them.
  async headers() {
    return [{ source: "/promo/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }];
  },
};

export default nextConfig;
