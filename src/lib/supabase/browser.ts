import { createBrowserClient } from "@supabase/ssr";

// NEXT_PUBLIC_* must be referenced literally so the bundler can inline it
export const createClient = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
