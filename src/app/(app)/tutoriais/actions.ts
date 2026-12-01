"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { artigos } from "../ajuda/conteudo";
import { COLUNAS_COMENTARIO, MAX_COMENTARIO, paraComentario, POR_PAGINA, type Comentario, type LinhaComentario } from "./comentarios-logica";

type R = { ok: true } | { ok: false; error: string };

// só slug de vídeo que existe no conteúdo (o banco ainda confere o formato)
const slugOk = z.string().refine((s) => artigos.some((a) => a.slug === s));

const revalidar = (slug: string) => { revalidatePath(`/tutoriais/${slug}`); revalidatePath("/tutoriais"); };

// nota pessoal (também do visualizador): troca a anterior; o RLS garante que é a do próprio usuário
export async function avaliarTutorial(slug: string, stars: number): Promise<R> {
  const me = await requireMember();
  if (!slugOk.safeParse(slug).success || !z.number().int().min(1).max(5).safeParse(stars).success) return { ok: false, error: "Avaliação inválida." };
  const sb = await createClient();
  const { error } = await sb.from("tutorial_ratings").upsert({ slug, user_id: me.userId, stars, updated_at: new Date().toISOString() }, { onConflict: "slug,user_id" });
  if (error) return { ok: false, error: "Não foi possível salvar a avaliação." };
  revalidar(slug);
  return { ok: true };
}

// autor e nome vêm do gatilho do banco; o AdsForge só tem vídeos em português
export async function comentarTutorial(slug: string, body: string): Promise<R> {
  await requireMember();
  const texto = z.string().trim().min(2).max(MAX_COMENTARIO).safeParse(body);
  if (!slugOk.safeParse(slug).success || !texto.success) return { ok: false, error: "Comentário inválido." };
  const sb = await createClient();
  const { error } = await sb.from("tutorial_comments").insert({ slug, body: texto.data, lang: "pt" });
  if (error) return { ok: false, error: "Não foi possível publicar o comentário." };
  revalidar(slug);
  return { ok: true };
}

export async function apagarComentario(id: string): Promise<R> {
  const me = await requireMember();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Comentário inválido." };
  const sb = await createClient();
  const { data, error } = await sb.from("tutorial_comments").delete().eq("id", id).eq("user_id", me.userId).select("slug");
  if (error || !data?.length) return { ok: false, error: "Não foi possível apagar o comentário." };
  revalidar(data[0].slug as string);
  return { ok: true };
}

// "Carregar mais": os próximos 50 mais antigos que `antes`
export async function maisComentarios(slug: string, antes: string): Promise<{ ok: true; itens: Comentario[]; mais: boolean } | { ok: false; error: string }> {
  const me = await requireMember();
  if (!slugOk.safeParse(slug).success || !z.iso.datetime({ offset: true }).safeParse(antes).success) return { ok: false, error: "Pedido inválido." };
  const sb = await createClient();
  const { data, error } = await sb.from("tutorial_comments").select(COLUNAS_COMENTARIO).eq("slug", slug).eq("lang", "pt").lt("created_at", antes).order("created_at", { ascending: false }).limit(POR_PAGINA + 1);
  if (error) return { ok: false, error: "Não foi possível carregar os comentários." };
  const linhas = (data ?? []) as LinhaComentario[];
  return { ok: true, itens: linhas.slice(0, POR_PAGINA).map((r) => paraComentario(r, me.userId)), mais: linhas.length > POR_PAGINA };
}
