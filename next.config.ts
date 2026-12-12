import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // the Docker image ships only .next/standalone (traced server + node_modules subset), not the full node_modules
  output: "standalone",
  serverExternalPackages: ["undici", "socks"],
  cacheComponents: true,
  // prefetch of each route's "App Shell" through <Link> (recommended by Next alongside cacheComponents)
  partialPrefetching: true,
  // staleTimes: already opened screens come back instantly for 30 s (actions and router.refresh invalidate this cache)
  experimental: { authInterrupts: true, staleTimes: { dynamic: 30 } },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
