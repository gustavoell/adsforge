"use server";
import { randomUUID } from "node:crypto";
import { openAsBlob } from "node:fs";
import { rm } from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import type { Media } from "@/lib/db-types";
import { driveDownloadUrl } from "@/lib/drive";
import { alturaPasta, checkFile, MAX_NIVEIS_PASTA, nivelPasta, safeFileName, verifyStored } from "@/lib/media-rules";
import { admin } from "@/lib/supabase/admin";
import { downloadToTemp, ImportError } from "@/lib/url-import";
import { envioEUso } from "./uso";

// dono e gestor escrevem; visualizador é só leitura (reconferido aqui, além do RLS)
async function requireWriter() {
  const m = await requireMember();
  if (m.role === "visualizador") throw new Error("Sem permissão");
  return m;
}

const COLS = "id,folder_id,name,kind,storage_path,size_bytes,width,height,mime_type,duration_sec,status,error,thumbnail_media_id";
const BUCKET = "media";
const id = z.uuid();
const folderId = id.nullable();

// ---------- upload direto do navegador (URL assinada) ----------

const iniciarSchema = z.object({
  name: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  size: z.number().int().positive(),
  folderId,
  width: z.number().int().positive().max(100000).nullable(),
  height: z.number().int().positive().max(100000).nullable(),
  duration: z.number().positive().max(86400).nullable(),
});

export type IniciarResult = { ok: true; mediaId: string; path: string; token: string } | { ok: false; error: string };

export async function iniciarUpload(input: z.input<typeof iniciarSchema>): Promise<IniciarResult> {
  await requireWriter();
  const p = iniciarSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Dados do arquivo inválidos." };
  const c = checkFile(p.data.name, p.data.mime, p.data.size);
  if (!c.ok) return c;
  const mediaId = randomUUID();
  const path = `${mediaId}/${safeFileName(p.data.name)}`;
  const db = admin();
  const { error } = await db.from("media").insert({
    id: mediaId, folder_id: p.data.folderId, name: p.data.name, kind: c.kind, storage_path: path, size_bytes: p.data.size,
    width: p.data.width, height: p.data.height, duration_sec: p.data.duration, mime_type: c.mime, status: "processing",
  });
  if (error) return { ok: false, error: "Não foi possível registrar o arquivo." };
  const { data, error: e2 } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
  if (e2 || !data) {
    await db.from("media").delete().eq("id", mediaId);
    return { ok: false, error: "Não foi possível preparar o envio." };
  }
  return { ok: true, mediaId, path, token: data.token };
}

export async function finalizarUpload(mediaId: string, enviado: boolean, motivo?: string): Promise<{ ok: boolean; error?: string }> {
  await requireWriter();
  if (!id.safeParse(mediaId).success) return { ok: false, error: "Arquivo inválido." };
  const db = admin();
  const { data: m } = await db.from("media").select("name,kind,mime_type,storage_path,status").eq("id", mediaId).maybeSingle();
  if (!m || m.status !== "processing") return { ok: false, error: "Arquivo inválido." };
  // confere que o objeto realmente chegou ao Storage
  const [dir, file] = m.storage_path.split("/");
  const { data: objs } = enviado ? await db.storage.from(BUCKET).list(dir, { search: file }) : { data: null };
  const obj = objs?.find((o) => o.name === file);
  // não confia no tamanho/tipo declarados pelo navegador: confere o objeto realmente armazenado
  const real = Number((obj?.metadata as { size?: number } | null)?.size);
  const chk = !enviado ? { ok: false as const, error: motivo ?? "O envio não foi concluído." }
    : !obj ? { ok: false as const, error: "O envio não foi concluído." }
    : verifyStored(m.kind, m.mime_type ?? "", real, String((obj.metadata as { mimetype?: string } | null)?.mimetype ?? ""));
  const ok = chk.ok;
  const error = chk.ok ? null : chk.error.slice(0, 300);
  if (obj && !ok) await db.storage.from(BUCKET).remove([m.storage_path]);
  await db.from("media").update(ok ? { status: "ready", error: null, size_bytes: real } : { status: "error", error }).eq("id", mediaId);
  await logActivity({ action: "midia.enviar", targetType: "media", targetId: mediaId, result: ok ? "ok" : "erro", detail: { name: m.name, error } });
  revalidatePath("/midia");
  return ok ? { ok: true } : { ok: false, error: error ?? undefined };
}

// ---------- importar por link (baixa no servidor) ----------

export async function importFromUrl(url: string, pasta: string | null): Promise<Media> {
  await requireWriter();
  const folder = folderId.parse(pasta);
  let link = url.trim();
  if (/^https?:\/\/drive\.google\.com\//i.test(link)) {
    const d = driveDownloadUrl(link);
    if (!d) throw new ImportError("Link do Drive não reconhecido. Use o link de compartilhamento de um arquivo (não de uma pasta).");
    link = d;
  }
  const dl = await downloadToTemp(link);
  const mediaId = randomUUID();
  const path = `${mediaId}/${safeFileName(dl.name)}`;
  const db = admin();
  try {
    const c = checkFile(dl.name, dl.mime, dl.size);
    if (!c.ok) throw new ImportError(c.error);
    // Blob apoiado em arquivo: o supabase-js lê do disco sem carregar tudo na memória
    const { error } = await db.storage.from(BUCKET).upload(path, await openAsBlob(dl.file, { type: dl.mime }), { contentType: dl.mime });
    if (error) throw new ImportError("Não foi possível salvar o arquivo no armazenamento.");
    const { data, error: e2 } = await db.from("media").insert({
      id: mediaId, folder_id: folder, name: dl.name.slice(0, 200), kind: c.kind, storage_path: path, size_bytes: dl.size, mime_type: c.mime, status: "ready",
    }).select(COLS).single();
    if (e2 || !data) {
      await db.storage.from(BUCKET).remove([path]);
      throw new ImportError("Não foi possível registrar o arquivo.");
    }
    await logActivity({ action: "midia.importar", targetType: "media", targetId: mediaId, result: "ok", detail: { name: dl.name, host: new URL(link).hostname } });
    revalidatePath("/midia");
    return data as Media;
  } finally {
    await rm(dl.dir, { recursive: true, force: true });
  }
}

// o Next esconde a mensagem de erros lançados em produção: a tela usa este retorno
export async function importarPorLink(url: string, pasta: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await importFromUrl(url, pasta);
    return { ok: true };
  } catch (e) {
    await logActivity({ action: "midia.importar", targetType: "media", result: "erro", detail: { error: e instanceof Error ? e.message : String(e) } });
    return { ok: false, error: e instanceof ImportError ? e.message : "Não foi possível importar o link." };
  }
}

// ---------- pastas e itens (formulários) ----------

function fim(pasta: string | null | undefined, erro?: string): never {
  revalidatePath("/midia");
  const q = new URLSearchParams();
  if (pasta && id.safeParse(pasta).success) q.set("pasta", pasta);
  if (erro) q.set("erro", erro);
  redirect(`/midia${q.size ? `?${q}` : ""}`);
}

const pastaAtual = (fd: FormData) => String(fd.get("pasta") ?? "") || null;
const nomeSchema = z.string().trim().min(1).max(80);

// cria a pasta sob `pai` (null = raiz), respeitando o limite de níveis
async function inserirPasta(nome: string, pai: string | null): Promise<{ id: string } | { error: string }> {
  const db = admin();
  if (pai) {
    const { data: todas } = await db.from("media_folders").select("id,parent_id");
    if (nivelPasta(todas ?? [], pai) >= MAX_NIVEIS_PASTA) return { error: `Limite de ${MAX_NIVEIS_PASTA} níveis de pasta atingido` };
  }
  const { data, error } = await db.from("media_folders").insert({ name: nome, parent_id: pai }).select("id").single();
  await logActivity({ action: "midia.pasta.criar", targetType: "media_folder", targetId: data?.id, result: error ? "erro" : "ok", detail: { name: nome } });
  return error || !data ? { error: "Não foi possível criar a pasta." } : { id: data.id };
}

// "pai" = onde a pasta nasce (vazio = raiz); "pasta" = para onde a tela volta
export async function criarPasta(fd: FormData) {
  await requireWriter();
  const pasta = pastaAtual(fd);
  const nome = nomeSchema.safeParse(fd.get("nome"));
  if (!nome.success) fim(pasta, "Informe o nome da pasta.");
  const pai = String(fd.get("pai") ?? "");
  const r = await inserirPasta(nome.data, id.safeParse(pai).success ? pai : null);
  fim(pasta, "error" in r ? r.error : undefined);
}

// "Nova pasta..." da janela de Upload: cria na raiz e devolve o id para o envio usar
export async function criarPastaRapida(nome: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireWriter();
  const n = nomeSchema.safeParse(nome);
  if (!n.success) return { ok: false, error: "Informe o nome da pasta." };
  const r = await inserirPasta(n.data, null);
  if ("error" in r) return { ok: false, error: r.error };
  revalidatePath("/midia");
  return { ok: true, id: r.id };
}

// "Criar campanha com mídias": até 500 arquivos prontos da pasta (com "Incluir subpastas", também os das subpastas), na ordem da lista
export async function midiasDaPasta(pasta: string, sub: boolean): Promise<{ ids: string[]; total: number }> {
  await requireWriter();
  if (!id.safeParse(pasta).success) return { ids: [], total: 0 };
  const db = admin();
  const pastas = new Set([pasta]);
  if (sub) {
    const { data: todas } = await db.from("media_folders").select("id,parent_id");
    for (let grew = true; grew; ) { grew = false; for (const f of todas ?? []) if (f.parent_id && pastas.has(f.parent_id) && !pastas.has(f.id)) { pastas.add(f.id); grew = true; } }
  }
  const { data, count } = await db.from("media").select("id", { count: "exact" }).in("folder_id", [...pastas]).eq("status", "ready").order("name").order("id").limit(500);
  const ids = (data ?? []).map((m) => m.id);
  return { ids, total: count ?? ids.length };
}

export async function renomearPasta(fd: FormData) {
  await requireWriter();
  const pasta = pastaAtual(fd);
  const p = z.object({ id, nome: nomeSchema }).safeParse({ id: fd.get("id"), nome: fd.get("nome") });
  if (!p.success) fim(pasta, "Informe o nome da pasta.");
  const { error } = await admin().from("media_folders").update({ name: p.data.nome }).eq("id", p.data.id);
  await logActivity({ action: "midia.pasta.renomear", targetType: "media_folder", targetId: p.data.id, result: error ? "erro" : "ok", detail: { name: p.data.nome } });
  fim(pasta, error ? "Não foi possível renomear." : undefined);
}

export async function moverPasta(fd: FormData) {
  await requireWriter();
  const pasta = pastaAtual(fd);
  const p = z.object({ id, destino: z.string() }).safeParse({ id: fd.get("id"), destino: fd.get("destino") ?? "" });
  if (!p.success || (p.data.destino && !id.safeParse(p.data.destino).success)) fim(pasta, "Dados inválidos.");
  const destino = p.data.destino || null;
  const db = admin();
  const { data: todas } = await db.from("media_folders").select("id,parent_id");
  if (nivelPasta(todas ?? [], destino) + alturaPasta(todas ?? [], p.data.id) > MAX_NIVEIS_PASTA) fim(pasta, `Limite de ${MAX_NIVEIS_PASTA} níveis de pasta atingido`);
  // impede ciclo: sobe a partir do destino e não pode cruzar a própria pasta
  for (let cur = destino, n = 0; cur; n++) {
    if (cur === p.data.id || n > 50) fim(pasta, "Não é possível mover uma pasta para dentro dela mesma.");
    cur = (await db.from("media_folders").select("parent_id").eq("id", cur).maybeSingle()).data?.parent_id ?? null;
  }
  const { error } = await db.from("media_folders").update({ parent_id: destino }).eq("id", p.data.id);
  await logActivity({ action: "midia.pasta.mover", targetType: "media_folder", targetId: p.data.id, result: error ? "erro" : "ok", detail: { destino } });
  fim(pasta, error ? "Não foi possível mover a pasta." : undefined);
}

export async function excluirPasta(fd: FormData) {
  await requireWriter();
  const pasta = pastaAtual(fd);
  const p = id.safeParse(fd.get("id"));
  if (!p.success) fim(pasta, "Dados inválidos.");
  const db = admin();
  // como na referência: as subpastas saem junto (on delete cascade) e as mídias voltam para "Sem pasta" (on delete set null)
  const { data: antes } = await db.from("media_folders").select("name").eq("id", p.data).maybeSingle();
  const { error } = await db.from("media_folders").delete().eq("id", p.data);
  await logActivity({ action: "midia.pasta.excluir", targetType: "media_folder", targetId: p.data, result: error ? "erro" : "ok", detail: { name: antes?.name } });
  fim(pasta, error ? "Não foi possível excluir a pasta." : undefined);
}

const idsSchema = z.array(id).min(1).max(200);

export async function moverMidia(fd: FormData) {
  await requireWriter();
  const pasta = pastaAtual(fd);
  const ids = idsSchema.safeParse(fd.getAll("id"));
  const destino = String(fd.get("destino") ?? "") || null;
  if (!ids.success) fim(pasta, "Selecione ao menos um arquivo.");
  if (destino && !id.safeParse(destino).success) fim(pasta, "Pasta inválida.");
  const { error } = await admin().from("media").update({ folder_id: destino }).in("id", ids.data);
  await logActivity({ action: "midia.mover", targetType: "media", result: error ? "erro" : "ok", detail: { ids: ids.data, destino } });
  fim(pasta, error ? "Não foi possível mover." : undefined);
}

export async function excluirMidia(fd: FormData) {
  await requireWriter();
  const pasta = pastaAtual(fd);
  const ids = idsSchema.safeParse(fd.getAll("id"));
  if (!ids.success) fim(pasta, "Selecione ao menos um arquivo.");
  const db = admin();
  const { data: rows } = await db.from("media").select("id,name,storage_path").in("id", ids.data);
  const lista = rows ?? [];
  const { error } = await db.from("media").delete().in("id", ids.data);
  if (error) fim(pasta, "Não foi possível excluir.");
  // linhas primeiro: se o Storage falhar sobra só um objeto órfão, nunca uma linha apontando para nada
  const { error: e1 } = lista.length ? await db.storage.from(BUCKET).remove(lista.map((r) => r.storage_path)) : { error: null };
  if (e1) await logActivity({ action: "midia.excluir.storage", targetType: "media", result: "erro", detail: { paths: lista.map((r) => r.storage_path), error: e1.message } });
  for (const r of lista) {
    await logActivity({ action: "midia.excluir", targetType: "media", targetId: r.id, result: "ok", detail: { name: r.name } });
  }
  fim(pasta, e1 ? "Itens excluídos, mas alguns arquivos não saíram do armazenamento." : undefined);
}

// renomeia um arquivo (sem redirecionar: o modal da lista usa este retorno)
export async function renomearMidia(mediaId: string, nome: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireWriter();
  const p = z.object({ id, nome: z.string().trim().min(1).max(200) }).safeParse({ id: mediaId, nome });
  if (!p.success) return { ok: false, error: "Informe um nome de 1 a 200 caracteres." };
  const { error } = await admin().from("media").update({ name: p.data.nome }).eq("id", p.data.id);
  await logActivity({ action: "midia.renomear", targetType: "media", targetId: p.data.id, result: error ? "erro" : "ok", detail: { name: p.data.nome } });
  if (error) return { ok: false, error: "Não foi possível renomear." };
  revalidatePath("/midia");
  return { ok: true };
}

// ---------- capa do vídeo ----------

export type ImagemCapa = { id: string; name: string; url: string | null };

// janela "Definir capa": até 50 imagens prontas por busca (só ao abrir; a página da lista não carrega a biblioteca inteira)
export async function imagensParaCapa(busca: string): Promise<ImagemCapa[]> {
  await requireWriter();
  const q = z.string().trim().max(80).catch("").parse(busca);
  const db = admin();
  let mq = db.from("media").select("id,name,storage_path").eq("kind", "image").eq("status", "ready").order("name").order("id").limit(50);
  if (q) mq = mq.ilike("name", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const { data } = await mq;
  const imgs = data ?? [];
  const { data: urls } = imgs.length ? await db.storage.from(BUCKET).createSignedUrls(imgs.map((m) => m.storage_path), 3600) : { data: [] };
  const url = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
  return imgs.map((m) => ({ id: m.id, name: m.name, url: url.get(m.storage_path) ?? null }));
}

// capa null = remover (o criativo volta a usar a miniatura gerada pela Meta)
export async function definirCapa(videoId: string, capaId: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireWriter();
  const p = z.object({ video: id, capa: id.nullable() }).safeParse({ video: videoId, capa: capaId });
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  const { video, capa } = p.data;
  const db = admin();
  if (capa) {
    // o banco só recusa capa que não é imagem; pronta também, porque o worker baixa o arquivo do Storage
    const { data } = await db.from("media").select("kind,status").eq("id", capa).maybeSingle();
    if (data?.kind !== "image" || data.status !== "ready") return { ok: false, error: "Escolha uma imagem pronta da Biblioteca de Mídia." };
  }
  const { data, error } = await db.from("media").update({ thumbnail_media_id: capa }).eq("id", video).eq("kind", "video").select("id");
  const falhou = !!error || !data?.length;
  await logActivity({ action: capa ? "midia.capa.definir" : "midia.capa.remover", targetType: "media", targetId: video, result: falhou ? "erro" : "ok", detail: { capa } });
  if (falhou) return { ok: false, error: capa ? "Não foi possível definir a capa." : "Não foi possível remover a capa." };
  revalidatePath("/midia");
  return { ok: true };
}

// "Enviado em" e "Uso" da janela Editar detalhes do assistente (busca só ao abrir: o passo 1 carrega até 300 mídias)
export async function detalhesMidia(mediaId: string): Promise<{ enviadoEm: string | null; uso: number }> {
  await requireMember();
  if (!id.safeParse(mediaId).success) return { enviadoEm: null, uso: 0 };
  const { envio, uso } = await envioEUso([mediaId]);
  return { enviadoEm: envio[mediaId] ?? null, uso: uso[mediaId] ?? 0 };
}
