"use server";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Chamada após o login: se ainda não existe nenhum membro, quem entrou vira dono (atômico no banco).
export async function reivindicarDono(): Promise<void> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;
  const nome = user.email?.split("@")[0] ?? "Dono";
  await admin().rpc("claim_first_dono", { p_user: user.id, p_name: nome });
}
