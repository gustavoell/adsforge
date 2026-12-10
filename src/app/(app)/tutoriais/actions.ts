"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { articles } from "../ajuda/content";
import { COMMENT_COLUMNS, MAX_COMMENT_LENGTH, toComment, COMMENTS_PER_PAGE, type TutorialComment, type CommentRow } from "./comments-logic";

type R = { ok: true } | { ok: false; error: string };

// only video slugs that exist in the content (the database still checks the format)
const slugOk = z.string().refine((s) => articles.some((a) => a.slug === s));

const revalidateTutorial = (slug: string) => { revalidatePath(`/tutoriais/${slug}`); revalidatePath("/tutoriais"); };

// personal rating (viewers too): replaces the previous one; RLS ensures it is the user's own
export async function rateTutorial(slug: string, stars: number): Promise<R> {
  const me = await requireMember();
  if (!slugOk.safeParse(slug).success || !z.number().int().min(1).max(5).safeParse(stars).success) return { ok: false, error: "Avaliação inválida." };
  const sb = await createClient();
  const { error } = await sb.from("tutorial_ratings").upsert({ slug, user_id: me.userId, stars, updated_at: new Date().toISOString() }, { onConflict: "slug,user_id" });
  if (error) return { ok: false, error: "Não foi possível salvar a avaliação." };
  revalidateTutorial(slug);
  return { ok: true };
}

// author and name come from the database trigger; AdsForge only has videos in Portuguese
export async function commentOnTutorial(slug: string, body: string): Promise<R> {
  await requireMember();
  const text = z.string().trim().min(2).max(MAX_COMMENT_LENGTH).safeParse(body);
  if (!slugOk.safeParse(slug).success || !text.success) return { ok: false, error: "Comentário inválido." };
  const sb = await createClient();
  const { error } = await sb.from("tutorial_comments").insert({ slug, body: text.data, lang: "pt" });
  if (error) return { ok: false, error: "Não foi possível publicar o comentário." };
  revalidateTutorial(slug);
  return { ok: true };
}

export async function deleteComment(id: string): Promise<R> {
  const me = await requireMember();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Comentário inválido." };
  const sb = await createClient();
  const { data, error } = await sb.from("tutorial_comments").delete().eq("id", id).eq("user_id", me.userId).select("slug");
  if (error || !data?.length) return { ok: false, error: "Não foi possível apagar o comentário." };
  revalidateTutorial(data[0].slug as string);
  return { ok: true };
}

// "Carregar mais": the next 50 older than `before`
export async function loadMoreComments(slug: string, before: string): Promise<{ ok: true; items: TutorialComment[]; hasMore: boolean } | { ok: false; error: string }> {
  const me = await requireMember();
  if (!slugOk.safeParse(slug).success || !z.iso.datetime({ offset: true }).safeParse(before).success) return { ok: false, error: "Pedido inválido." };
  const sb = await createClient();
  const { data, error } = await sb.from("tutorial_comments").select(COMMENT_COLUMNS).eq("slug", slug).eq("lang", "pt").lt("created_at", before).order("created_at", { ascending: false }).limit(COMMENTS_PER_PAGE + 1);
  if (error) return { ok: false, error: "Não foi possível carregar os comentários." };
  const rows = (data ?? []) as CommentRow[];
  return { ok: true, items: rows.slice(0, COMMENTS_PER_PAGE).map((r) => toComment(r, me.userId)), hasMore: rows.length > COMMENTS_PER_PAGE };
}
