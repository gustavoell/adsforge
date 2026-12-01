"use server";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { artigos } from "./conteudo";

// "Isso ajudou?": um voto por membro e artigo, votar de novo troca (o RLS garante que é o do próprio usuário)
export async function votarArtigo(slug: string, helpful: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireMember();
  if (!artigos.some((a) => a.slug === slug) || typeof helpful !== "boolean") return { ok: false, error: "Voto inválido." };
  const sb = await createClient();
  const { error } = await sb.from("help_article_feedback").upsert({ slug, user_id: me.userId, helpful, updated_at: new Date().toISOString() }, { onConflict: "slug,user_id" });
  return error ? { ok: false, error: "Não foi possível registrar seu voto." } : { ok: true };
}
