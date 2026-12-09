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
};

export default nextConfig;
