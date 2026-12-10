import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    // migration tests start an in-memory Postgres (PGlite) in beforeAll: on a loaded machine it exceeds the default 10 s
    hookTimeout: 60_000,
    testTimeout: 30_000,
    // fake values only so importing `env` doesn't throw in tests
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "http://localhost",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test",
      SUPABASE_SERVICE_ROLE_KEY: "test",
      META_APP_ID: "test",
      META_APP_SECRET: "test",
      ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
      APP_URL: "http://localhost:3000",
    },
  },
});
