import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import type { Media, MediaFolder } from "@/lib/db-types";
import { PAGE_SIZES } from "@/lib/table";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { MidiaView } from "./midia-view";
import { envioEUso } from "./uso";

export const metadata: Metadata = { title: "Biblioteca de Mídia" };

const COLS = "id,folder_id,name,kind,storage_path,size_bytes,width,height,mime_type,duration_sec,status,error,thumbnail_media_id";

export default async function MidiaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sp = await searchParams;
  const sb = await createClient();

  const { data: fs } = await sb.from("media_folders").select("id,parent_id,name").order("name");
  const pastas = (fs ?? []) as MediaFolder[];
  const atual = sp.pasta && pastas.some((f) => f.id === sp.pasta) ? sp.pasta : null;
  const sem = sp.pasta === "sem";
  const sub = sp.sub === "1";
  const q = (sp.q ?? "").trim().slice(0, 80);
  const tipo = sp.tipo === "image" || sp.tipo === "video" ? sp.tipo : "";
  const por = (PAGE_SIZES as readonly number[]).includes(Number(sp.por)) ? Number(sp.por) : PAGE_SIZES[0];
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);

  // sem pasta escolhida = "Todas as mídias" (biblioteca inteira); a busca por nome também vale para toda ela
  let mq = sb.from("media").select(COLS, { count: "exact" }).order("name").order("id").range((pagina - 1) * por, pagina * por - 1);
  if (q) mq = mq.ilike("name", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  else if (sem) mq = mq.is("folder_id", null);
  else if (atual) {
    const ids = new Set([atual]); // com "incluir subpastas", entram os descendentes
    if (sub) for (let grew = true; grew; ) { grew = false; for (const f of pastas) if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) { ids.add(f.id); grew = true; } }
    mq = ids.size > 1 ? mq.in("folder_id", [...ids]) : mq.eq("folder_id", atual);
  }
  if (tipo) mq = mq.eq("kind", tipo);
  const cnt = (kind?: string) => { const b = sb.from("media").select("id", { count: "exact", head: true }); return kind ? b.eq("kind", kind) : b; };
  const [{ data: ms, count }, all, imgs, vids] = await Promise.all([mq, cnt(), cnt("image"), cnt("video")]);
  const itens = (ms ?? []) as Media[];
  const total = count ?? 0;

  // URLs assinadas de 1h dos arquivos prontos da página (miniatura das imagens; o vídeo toca na janela de detalhes)
  const thumbs: Record<string, string> = {};
  const prontas = itens.filter((m) => m.status === "ready");
  // nome da capa de cada vídeo da página (a imagem pode estar em outra pasta ou página)
  const capaIds = [...new Set(itens.flatMap((m) => (m.kind === "video" && m.thumbnail_media_id ? [m.thumbnail_media_id] : [])))];
  const [{ data: urls }, { envio, uso }, { data: cs }] = await Promise.all([
    prontas.length ? admin().storage.from("media").createSignedUrls(prontas.map((m) => m.storage_path), 3600) : Promise.resolve({ data: [] }),
    envioEUso(itens.map((m) => m.id)),
    capaIds.length ? sb.from("media").select("id,name").in("id", capaIds) : Promise.resolve({ data: [] }),
  ]);
  for (const s of urls ?? []) if (s.signedUrl && s.path) thumbs[s.path] = s.signedUrl;
  const nomeCapa = new Map((cs ?? []).map((c) => [c.id, c.name]));
  const capas: Record<string, string> = {};
  for (const m of itens) if (m.thumbnail_media_id && nomeCapa.has(m.thumbnail_media_id)) capas[m.id] = nomeCapa.get(m.thumbnail_media_id)!;

  return (
    <MidiaView
      key={`${atual}|${sem}|${sub}|${q}|${tipo}|${pagina}|${por}`} // recomeça (seleção zerada) a cada pasta/página/filtro
      pastas={pastas} atual={atual} sem={sem} sub={sub} itens={itens} thumbs={thumbs} capas={capas} envio={envio} uso={uso} q={q} tipo={tipo} pagina={pagina} por={por} total={total}
      paginas={Math.max(1, Math.ceil(total / por))} podeEditar={me.role !== "visualizador"} erro={sp.erro}
      totais={{ arquivos: all.count ?? 0, imagens: imgs.count ?? 0, videos: vids.count ?? 0 }}
    />
  );
}
