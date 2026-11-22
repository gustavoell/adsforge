import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    // valores falsos só para o import de `env` não lançar nos testes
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
