import { createBrowserClient } from "@supabase/ssr";

// NEXT_PUBLIC_* precisa ser referenciada literalmente para o bundler inlinar
export const createClient = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
