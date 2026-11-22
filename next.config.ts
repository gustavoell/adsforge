import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // staleTimes: telas já abertas voltam na hora por 30 s (ações e router.refresh invalidam esse cache)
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
