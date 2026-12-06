import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  serverExternalPackages: ["undici", "socks"],
  cacheComponents: true,
  // prefetch do "App Shell" de cada rota pelos <Link> (recomendado pelo Next junto com cacheComponents)
  partialPrefetching: true,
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
