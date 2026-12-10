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
import { folderHeight, checkFile, MAX_FOLDER_DEPTH, folderDepth, safeFileName, verifyStored } from "@/lib/media-rules";
import { admin } from "@/lib/supabase/admin";
import { downloadToTemp, ImportError } from "@/lib/url-import";
import { uploadsAndUsage } from "./usage";

// owner and manager write; viewer is read-only (re-checked here, on top of RLS)
async function requireWriter() {
  const m = await requireMember();
  if (m.role === "visualizador") throw new Error("Sem permissão");
  return m;
}

const COLS = "id,folder_id,name,kind,storage_path,size_bytes,width,height,mime_type,duration_sec,status,error,thumbnail_media_id";
const BUCKET = "media";
const id = z.uuid();
const folderId = id.nullable();

// ---------- direct upload from the browser (signed URL) ----------

const startUploadSchema = z.object({
  name: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  size: z.number().int().positive(),
  folderId,
  width: z.number().int().positive().max(100000).nullable(),
  height: z.number().int().positive().max(100000).nullable(),
  duration: z.number().positive().max(86400).nullable(),
});

export type StartUploadResult = { ok: true; mediaId: string; path: string; token: string } | { ok: false; error: string };

export async function startUpload(input: z.input<typeof startUploadSchema>): Promise<StartUploadResult> {
  await requireWriter();
  const p = startUploadSchema.safeParse(input);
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

export async function finishUpload(mediaId: string, uploaded: boolean, reason?: string): Promise<{ ok: boolean; error?: string }> {
  await requireWriter();
  if (!id.safeParse(mediaId).success) return { ok: false, error: "Arquivo inválido." };
  const db = admin();
  const { data: m } = await db.from("media").select("name,kind,mime_type,storage_path,status").eq("id", mediaId).maybeSingle();
  if (!m || m.status !== "processing") return { ok: false, error: "Arquivo inválido." };
  // checks that the object actually reached Storage
  const [dir, file] = m.storage_path.split("/");
  const { data: objs } = uploaded ? await db.storage.from(BUCKET).list(dir, { search: file }) : { data: null };
  const obj = objs?.find((o) => o.name === file);
  // does not trust the size/type declared by the browser: checks the object actually stored
  const real = Number((obj?.metadata as { size?: number } | null)?.size);
  const chk = !uploaded ? { ok: false as const, error: reason ?? "O envio não foi concluído." }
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

// ---------- import by link (downloaded on the server) ----------

export async function importFromUrl(url: string, folder: string | null): Promise<Media> {
  await requireWriter();
  const parsedFolder = folderId.parse(folder);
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
    // file-backed Blob: supabase-js reads from disk without loading everything into memory
    const { error } = await db.storage.from(BUCKET).upload(path, await openAsBlob(dl.file, { type: dl.mime }), { contentType: dl.mime });
    if (error) throw new ImportError("Não foi possível salvar o arquivo no armazenamento.");
    const { data, error: e2 } = await db.from("media").insert({
      id: mediaId, folder_id: parsedFolder, name: dl.name.slice(0, 200), kind: c.kind, storage_path: path, size_bytes: dl.size, mime_type: c.mime, status: "ready",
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

// Next hides the message of errors thrown in production: the screen uses this return value
export async function importByLink(url: string, folder: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await importFromUrl(url, folder);
    return { ok: true };
  } catch (e) {
    await logActivity({ action: "midia.importar", targetType: "media", result: "erro", detail: { error: e instanceof Error ? e.message : String(e) } });
    return { ok: false, error: e instanceof ImportError ? e.message : "Não foi possível importar o link." };
  }
}

// ---------- folders and items (forms) ----------

function finish(folder: string | null | undefined, error?: string): never {
  revalidatePath("/midia");
  const q = new URLSearchParams();
  if (folder && id.safeParse(folder).success) q.set("pasta", folder);
  if (error) q.set("erro", error);
  redirect(`/midia${q.size ? `?${q}` : ""}`);
}

const currentFolder = (fd: FormData) => String(fd.get("pasta") ?? "") || null;
const nameSchema = z.string().trim().min(1).max(80);

// creates the folder under `parentId` (null = root), respecting the depth limit
async function insertFolder(name: string, parentId: string | null): Promise<{ id: string } | { error: string }> {
  const db = admin();
  if (parentId) {
    const { data: allFolders } = await db.from("media_folders").select("id,parent_id");
    if (folderDepth(allFolders ?? [], parentId) >= MAX_FOLDER_DEPTH) return { error: `Limite de ${MAX_FOLDER_DEPTH} níveis de pasta atingido` };
  }
  const { data, error } = await db.from("media_folders").insert({ name, parent_id: parentId }).select("id").single();
  await logActivity({ action: "midia.pasta.criar", targetType: "media_folder", targetId: data?.id, result: error ? "erro" : "ok", detail: { name } });
  return error || !data ? { error: "Não foi possível criar a pasta." } : { id: data.id };
}

// "pai" = where the folder is created (empty = root); "pasta" = where the screen returns to
export async function createFolder(fd: FormData) {
  await requireWriter();
  const folder = currentFolder(fd);
  const name = nameSchema.safeParse(fd.get("nome"));
  if (!name.success) finish(folder, "Informe o nome da pasta.");
  const parentId = String(fd.get("pai") ?? "");
  const r = await insertFolder(name.data, id.safeParse(parentId).success ? parentId : null);
  finish(folder, "error" in r ? r.error : undefined);
}

// the Upload dialog's "Nova pasta...": creates at the root and returns the id for the upload to use
export async function quickCreateFolder(name: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireWriter();
  const n = nameSchema.safeParse(name);
  if (!n.success) return { ok: false, error: "Informe o nome da pasta." };
  const r = await insertFolder(n.data, null);
  if ("error" in r) return { ok: false, error: r.error };
  revalidatePath("/midia");
  return { ok: true, id: r.id };
}

// "Criar campanha com mídias": up to 500 ready files from the folder (with "Incluir subpastas", also those in subfolders), in list order
export async function folderMediaIds(folder: string, sub: boolean): Promise<{ ids: string[]; total: number }> {
  await requireWriter();
  if (!id.safeParse(folder).success) return { ids: [], total: 0 };
  const db = admin();
  const folderIds = new Set([folder]);
  if (sub) {
    const { data: allFolders } = await db.from("media_folders").select("id,parent_id");
    for (let grew = true; grew; ) { grew = false; for (const f of allFolders ?? []) if (f.parent_id && folderIds.has(f.parent_id) && !folderIds.has(f.id)) { folderIds.add(f.id); grew = true; } }
  }
  const { data, count } = await db.from("media").select("id", { count: "exact" }).in("folder_id", [...folderIds]).eq("status", "ready").order("name").order("id").limit(500);
  const ids = (data ?? []).map((m) => m.id);
  return { ids, total: count ?? ids.length };
}

export async function renameFolder(fd: FormData) {
  await requireWriter();
  const folder = currentFolder(fd);
  const p = z.object({ id, name: nameSchema }).safeParse({ id: fd.get("id"), name: fd.get("nome") });
  if (!p.success) finish(folder, "Informe o nome da pasta.");
  const { error } = await admin().from("media_folders").update({ name: p.data.name }).eq("id", p.data.id);
  await logActivity({ action: "midia.pasta.renomear", targetType: "media_folder", targetId: p.data.id, result: error ? "erro" : "ok", detail: { name: p.data.name } });
  finish(folder, error ? "Não foi possível renomear." : undefined);
}

export async function moveFolder(fd: FormData) {
  await requireWriter();
  const folder = currentFolder(fd);
  const p = z.object({ id, destination: z.string() }).safeParse({ id: fd.get("id"), destination: fd.get("destino") ?? "" });
  if (!p.success || (p.data.destination && !id.safeParse(p.data.destination).success)) finish(folder, "Dados inválidos.");
  const destination = p.data.destination || null;
  const db = admin();
  const { data: allFolders } = await db.from("media_folders").select("id,parent_id");
  if (folderDepth(allFolders ?? [], destination) + folderHeight(allFolders ?? [], p.data.id) > MAX_FOLDER_DEPTH) finish(folder, `Limite de ${MAX_FOLDER_DEPTH} níveis de pasta atingido`);
  // prevents cycles: walks up from the destination and must not cross the folder itself
  for (let cur = destination, n = 0; cur; n++) {
    if (cur === p.data.id || n > 50) finish(folder, "Não é possível mover uma pasta para dentro dela mesma.");
    cur = (await db.from("media_folders").select("parent_id").eq("id", cur).maybeSingle()).data?.parent_id ?? null;
  }
  const { error } = await db.from("media_folders").update({ parent_id: destination }).eq("id", p.data.id);
  await logActivity({ action: "midia.pasta.mover", targetType: "media_folder", targetId: p.data.id, result: error ? "erro" : "ok", detail: { destino: destination } });
  finish(folder, error ? "Não foi possível mover a pasta." : undefined);
}

export async function deleteFolder(fd: FormData) {
  await requireWriter();
  const folder = currentFolder(fd);
  const p = id.safeParse(fd.get("id"));
  if (!p.success) finish(folder, "Dados inválidos.");
  const db = admin();
  // as in the reference: subfolders go along (on delete cascade) and media go back to "Sem pasta" (on delete set null)
  const { data: before } = await db.from("media_folders").select("name").eq("id", p.data).maybeSingle();
  const { error } = await db.from("media_folders").delete().eq("id", p.data);
  await logActivity({ action: "midia.pasta.excluir", targetType: "media_folder", targetId: p.data, result: error ? "erro" : "ok", detail: { name: before?.name } });
  finish(folder, error ? "Não foi possível excluir a pasta." : undefined);
}

const idsSchema = z.array(id).min(1).max(200);

export async function moveMedia(fd: FormData) {
  await requireWriter();
  const folder = currentFolder(fd);
  const ids = idsSchema.safeParse(fd.getAll("id"));
  const destination = String(fd.get("destino") ?? "") || null;
  if (!ids.success) finish(folder, "Selecione ao menos um arquivo.");
  if (destination && !id.safeParse(destination).success) finish(folder, "Pasta inválida.");
  const { error } = await admin().from("media").update({ folder_id: destination }).in("id", ids.data);
  await logActivity({ action: "midia.mover", targetType: "media", result: error ? "erro" : "ok", detail: { ids: ids.data, destino: destination } });
  finish(folder, error ? "Não foi possível mover." : undefined);
}

export async function deleteMedia(fd: FormData) {
  await requireWriter();
  const folder = currentFolder(fd);
  const ids = idsSchema.safeParse(fd.getAll("id"));
  if (!ids.success) finish(folder, "Selecione ao menos um arquivo.");
  const db = admin();
  const { data: rows } = await db.from("media").select("id,name,storage_path").in("id", ids.data);
  const deleted = rows ?? [];
  const { error } = await db.from("media").delete().in("id", ids.data);
  if (error) finish(folder, "Não foi possível excluir.");
  // rows first: if Storage fails only an orphan object is left, never a row pointing to nothing
  const { error: e1 } = deleted.length ? await db.storage.from(BUCKET).remove(deleted.map((r) => r.storage_path)) : { error: null };
  if (e1) await logActivity({ action: "midia.excluir.storage", targetType: "media", result: "erro", detail: { paths: deleted.map((r) => r.storage_path), error: e1.message } });
  for (const r of deleted) {
    await logActivity({ action: "midia.excluir", targetType: "media", targetId: r.id, result: "ok", detail: { name: r.name } });
  }
  finish(folder, e1 ? "Itens excluídos, mas alguns arquivos não saíram do armazenamento." : undefined);
}

// renames a file (without redirecting: the list's modal uses this return value)
export async function renameMedia(mediaId: string, name: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireWriter();
  const p = z.object({ id, name: z.string().trim().min(1).max(200) }).safeParse({ id: mediaId, name });
  if (!p.success) return { ok: false, error: "Informe um nome de 1 a 200 caracteres." };
  const { error } = await admin().from("media").update({ name: p.data.name }).eq("id", p.data.id);
  await logActivity({ action: "midia.renomear", targetType: "media", targetId: p.data.id, result: error ? "erro" : "ok", detail: { name: p.data.name } });
  if (error) return { ok: false, error: "Não foi possível renomear." };
  revalidatePath("/midia");
  return { ok: true };
}

// ---------- video thumbnail ----------

export type ThumbnailImage = { id: string; name: string; url: string | null };

// "Definir capa" dialog: up to 50 ready images per search (only on open; the list page does not load the whole library)
export async function thumbnailImages(search: string): Promise<ThumbnailImage[]> {
  await requireWriter();
  const q = z.string().trim().max(80).catch("").parse(search);
  const db = admin();
  let mq = db.from("media").select("id,name,storage_path").eq("kind", "image").eq("status", "ready").order("name").order("id").limit(50);
  if (q) mq = mq.ilike("name", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const { data } = await mq;
  const imgs = data ?? [];
  const { data: urls } = imgs.length ? await db.storage.from(BUCKET).createSignedUrls(imgs.map((m) => m.storage_path), 3600) : { data: [] };
  const url = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
  return imgs.map((m) => ({ id: m.id, name: m.name, url: url.get(m.storage_path) ?? null }));
}

// null thumbnail = remove (the creative goes back to the thumbnail generated by Meta)
export async function setThumbnail(videoId: string, thumbnailId: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireWriter();
  const p = z.object({ video: id, thumbnail: id.nullable() }).safeParse({ video: videoId, thumbnail: thumbnailId });
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  const { video, thumbnail } = p.data;
  const db = admin();
  if (thumbnail) {
    // the database only rejects a thumbnail that is not an image; it must also be ready, because the worker downloads the file from Storage
    const { data } = await db.from("media").select("kind,status").eq("id", thumbnail).maybeSingle();
    if (data?.kind !== "image" || data.status !== "ready") return { ok: false, error: "Escolha uma imagem pronta da Biblioteca de Mídia." };
  }
  const { data, error } = await db.from("media").update({ thumbnail_media_id: thumbnail }).eq("id", video).eq("kind", "video").select("id");
  const failed = !!error || !data?.length;
  await logActivity({ action: thumbnail ? "midia.capa.definir" : "midia.capa.remover", targetType: "media", targetId: video, result: failed ? "erro" : "ok", detail: { capa: thumbnail } });
  if (failed) return { ok: false, error: thumbnail ? "Não foi possível definir a capa." : "Não foi possível remover a capa." };
  revalidatePath("/midia");
  return { ok: true };
}

// "Enviado em" and "Uso" of the wizard's Editar detalhes dialog (fetched only on open: step 1 loads up to 300 media)
export async function getMediaDetails(mediaId: string): Promise<{ uploadedAt: string | null; usage: number }> {
  await requireMember();
  if (!id.safeParse(mediaId).success) return { uploadedAt: null, usage: 0 };
  const { uploadedAt: uploads, usage: usages } = await uploadsAndUsage([mediaId]);
  return { uploadedAt: uploads[mediaId] ?? null, usage: usages[mediaId] ?? 0 };
}
