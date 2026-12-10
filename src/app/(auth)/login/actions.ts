"use server";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Called after login: if no member exists yet, whoever signed in becomes the owner (atomic in the database).
export async function claimOwnership(): Promise<void> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;
  const name = user.email?.split("@")[0] ?? "Dono";
  await admin().rpc("claim_first_dono", { p_user: user.id, p_name: name });
}
