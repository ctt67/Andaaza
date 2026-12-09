import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ship the receipt fonts with the serverless function that draws receipt images.
  outputFileTracingIncludes: {
    "/p/[id]/opengraph-image": ["./assets/fonts/**"],
  },
};

export default nextConfig;
