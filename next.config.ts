import type { NextConfig } from "next";
import { withSerwist } from '@serwist/turbopack';


const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: ['192.168.1.15','sedate-monday-estimate.ngrok-free.dev'],
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ['argon2'],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withSerwist(nextConfig);
