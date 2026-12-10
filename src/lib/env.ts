import { z } from "zod";

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().min(1),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  META_APP_ID: z.string().min(1),
  META_APP_SECRET: z.string().min(1),
  ENCRYPTION_KEY: z
    .string()
    .min(1)
    .refine((v) => Buffer.from(v, "base64").length === 32, "ENCRYPTION_KEY deve ser base64 de 32 bytes"),
  APP_URL: z.string().min(1),
  META_LOGIN_CONFIG_ID: z.string().optional().transform((v) => v || undefined), // empty = classic
});

export type Env = z.infer<typeof schema>;

export function parseEnv(raw: Record<string, string | undefined>) {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment variables - ${msg}`);
  }
  return r.data;
}

// Lazy evaluation keeps `next build` from failing while collecting routes without runtime variables in the build environment.
let cached: Env | undefined;

function getEnv(): Env {
  return (cached ??= parseEnv(process.env));
}

export const env: Env = new Proxy({} as Env, {
  get: (_target, prop) => Reflect.get(getEnv(), prop),
  set: (_target, prop, value) => Reflect.set(getEnv(), prop, value),
  deleteProperty: (_target, prop) => Reflect.deleteProperty(getEnv(), prop),
  has: (_target, prop) => Reflect.has(getEnv(), prop),
  ownKeys: () => Reflect.ownKeys(getEnv()),
  getOwnPropertyDescriptor: (_target, prop) => Reflect.getOwnPropertyDescriptor(getEnv(), prop),
});
