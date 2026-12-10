import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import type { Media, MediaFolder } from "@/lib/db-types";
import { PAGE_SIZES } from "@/lib/table";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { MediaView } from "./media-view";
import { uploadsAndUsage } from "./usage";

export const metadata: Metadata = { title: "Biblioteca de Mídia" };

const COLS = "id,folder_id,name,kind,storage_path,size_bytes,width,height,mime_type,duration_sec,status,error,thumbnail_media_id";

export default async function MediaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await connection(); // per-request data
  const me = await requireMember();
  const sp = await searchParams;
  const sb = await createClient();

  const { data: fs } = await sb.from("media_folders").select("id,parent_id,name").order("name");
  const folders = (fs ?? []) as MediaFolder[];
  const current = sp.pasta && folders.some((f) => f.id === sp.pasta) ? sp.pasta : null;
  const unfiled = sp.pasta === "sem";
  const sub = sp.sub === "1";
  const q = (sp.q ?? "").trim().slice(0, 80);
  const kind = sp.tipo === "image" || sp.tipo === "video" ? sp.tipo : "";
  const perPage = (PAGE_SIZES as readonly number[]).includes(Number(sp.por)) ? Number(sp.por) : PAGE_SIZES[0];
  const page = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);

  // no folder chosen = "Todas as mídias" (whole library); the name search also covers all of it
  let mq = sb.from("media").select(COLS, { count: "exact" }).order("name").order("id").range((page - 1) * perPage, page * perPage - 1);
  if (q) mq = mq.ilike("name", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  else if (unfiled) mq = mq.is("folder_id", null);
  else if (current) {
    const ids = new Set([current]); // with "incluir subpastas", descendants are included
    if (sub) for (let grew = true; grew; ) { grew = false; for (const f of folders) if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) { ids.add(f.id); grew = true; } }
    mq = ids.size > 1 ? mq.in("folder_id", [...ids]) : mq.eq("folder_id", current);
  }
  if (kind) mq = mq.eq("kind", kind);
  const cnt = (kind?: string) => { const b = sb.from("media").select("id", { count: "exact", head: true }); return kind ? b.eq("kind", kind) : b; };
  const [{ data: ms, count }, all, imgs, vids] = await Promise.all([mq, cnt(), cnt("image"), cnt("video")]);
  const items = (ms ?? []) as Media[];
  const total = count ?? 0;

  // 1h signed URLs of the page's ready files (image thumbnails; the video plays in the details dialog)
  const thumbs: Record<string, string> = {};
  const ready = items.filter((m) => m.status === "ready");
  // thumbnail name of each video on the page (the image may be in another folder or page)
  const thumbnailIds = [...new Set(items.flatMap((m) => (m.kind === "video" && m.thumbnail_media_id ? [m.thumbnail_media_id] : [])))];
  const [{ data: urls }, { uploadedAt, usage }, { data: cs }] = await Promise.all([
    ready.length ? admin().storage.from("media").createSignedUrls(ready.map((m) => m.storage_path), 3600) : Promise.resolve({ data: [] }),
    uploadsAndUsage(items.map((m) => m.id)),
    thumbnailIds.length ? sb.from("media").select("id,name").in("id", thumbnailIds) : Promise.resolve({ data: [] }),
  ]);
  for (const s of urls ?? []) if (s.signedUrl && s.path) thumbs[s.path] = s.signedUrl;
  const thumbnailNameById = new Map((cs ?? []).map((c) => [c.id, c.name]));
  const thumbnailNames: Record<string, string> = {};
  for (const m of items) if (m.thumbnail_media_id && thumbnailNameById.has(m.thumbnail_media_id)) thumbnailNames[m.id] = thumbnailNameById.get(m.thumbnail_media_id)!;

  return (
    <MediaView
      key={`${current}|${unfiled}|${sub}|${q}|${kind}|${page}|${perPage}`} // restarts (selection cleared) on every folder/page/filter
      folders={folders} current={current} unfiled={unfiled} withSubfolders={sub} items={items} thumbs={thumbs} thumbnailNames={thumbnailNames} uploadedAt={uploadedAt} usage={usage} q={q} kind={kind} page={page} perPage={perPage} total={total}
      pageCount={Math.max(1, Math.ceil(total / perPage))} canEdit={me.role !== "visualizador"} error={sp.erro}
      totals={{ files: all.count ?? 0, images: imgs.count ?? 0, videos: vids.count ?? 0 }}
    />
  );
}
