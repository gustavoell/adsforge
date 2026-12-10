"use server";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { articles } from "./content";

// "Isso ajudou?": one vote per member and article, voting again replaces it (RLS ensures it is the user's own)
export async function voteArticle(slug: string, helpful: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireMember();
  if (!articles.some((a) => a.slug === slug) || typeof helpful !== "boolean") return { ok: false, error: "Voto inválido." };
  const sb = await createClient();
  const { error } = await sb.from("help_article_feedback").upsert({ slug, user_id: me.userId, helpful, updated_at: new Date().toISOString() }, { onConflict: "slug,user_id" });
  return error ? { ok: false, error: "Não foi possível registrar seu voto." } : { ok: true };
}
