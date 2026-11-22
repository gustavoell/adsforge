import { FileVideo, Folder } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import type { Media, MediaFolder } from "@/lib/db-types";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { criarPasta, excluirMidia, excluirPasta, moverMidia, moverPasta, renomearPasta } from "./actions";
import { ConfirmButton } from "./confirm-button";
import { Uploader } from "./uploader";

const PAGE = 24;
const COLS = "id,folder_id,name,kind,storage_path,size_bytes,width,height,mime_type,duration_sec,status,error";
const input = "h-8 rounded-lg border bg-background px-2 text-sm";

const fmtSize = (n: number | null) => (n == null ? "" : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
const fmtDur = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

export default async function MidiaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireMember();
  const podeEditar = me.role !== "visualizador";
  const sp = await searchParams;
  const sb = await createClient();

  const { data: fs } = await sb.from("media_folders").select("id,parent_id,name").order("name");
  const pastas = (fs ?? []) as MediaFolder[];
  const byId = new Map(pastas.map((f) => [f.id, f]));
  const caminho = (fid: string | null): MediaFolder[] => {
    const out: MediaFolder[] = [];
    for (let c = fid ? byId.get(fid) : undefined; c && out.length < 50; c = c.parent_id ? byId.get(c.parent_id) : undefined) out.unshift(c);
    return out;
  };
  const atual = sp.pasta && byId.has(sp.pasta) ? sp.pasta : null;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const tipo = sp.tipo === "image" || sp.tipo === "video" ? sp.tipo : "";
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);
  const rotulo = (f: MediaFolder) => caminho(f.id).map((x) => x.name).join(" / ");
  const opcoes = pastas.map((f) => ({ id: f.id, label: rotulo(f) })).sort((a, b) => a.label.localeCompare(b.label));
  const descendentes = (raiz: string) => {
    const s = new Set([raiz]);
    for (let grew = true; grew; ) { grew = false; for (const f of pastas) if (f.parent_id && s.has(f.parent_id) && !s.has(f.id)) { s.add(f.id); grew = true; } }
    return s;
  };

  // busca por nome vale para a biblioteca inteira; sem busca, lista a pasta atual
  let mq = sb.from("media").select(COLS, { count: "exact" }).order("name").order("id").range((pagina - 1) * PAGE, pagina * PAGE - 1);
  if (q) mq = mq.ilike("name", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  else mq = atual ? mq.eq("folder_id", atual) : mq.is("folder_id", null);
  if (tipo) mq = mq.eq("kind", tipo);
  const { data: ms, count } = await mq;
  const itens = (ms ?? []) as Media[];
  const total = count ?? 0;
  const paginas = Math.max(1, Math.ceil(total / PAGE));

  // miniaturas: URLs assinadas de 1h só para as imagens da página
  const thumbs = new Map<string, string>();
  const imgs = itens.filter((m) => m.kind === "image" && m.status === "ready");
  if (imgs.length) {
    const { data } = await admin().storage.from("media").createSignedUrls(imgs.map((m) => m.storage_path), 3600);
    for (const s of data ?? []) if (s.signedUrl && s.path) thumbs.set(s.path, s.signedUrl);
  }

  const href = (extra: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | number | null> = { pasta: atual, q: q || null, tipo: tipo || null, ...extra };
    for (const [k, v] of Object.entries(base)) if (v) p.set(k, String(v));
    return `/midia${p.size ? `?${p}` : ""}`;
  };
  const subpastas = q ? [] : pastas.filter((f) => (f.parent_id ?? null) === atual);

  return (
    <div className="max-w-6xl space-y-4">
      <h1 className="text-2xl font-semibold">Biblioteca de mídia</h1>
      {sp.erro && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{sp.erro}</p>}

      <nav className="flex flex-wrap items-center gap-1 text-sm">
        <a href="/midia" className="underline-offset-4 hover:underline">Biblioteca</a>
        {caminho(atual).map((f) => (
          <span key={f.id}> / <a href={`/midia?pasta=${f.id}`} className="underline-offset-4 hover:underline">{f.name}</a></span>
        ))}
      </nav>

      {podeEditar && <Uploader pasta={atual} />}

      <div className="flex flex-wrap items-center gap-2">
        <form method="get" action="/midia" className="flex flex-wrap items-center gap-2">
          {atual && <input type="hidden" name="pasta" value={atual} />}
          <input name="q" defaultValue={q} placeholder="Buscar por nome (em toda a biblioteca)" className={`${input} w-72`} />
          <select name="tipo" defaultValue={tipo} className={input}>
            <option value="">Imagens e vídeos</option>
            <option value="image">Só imagens</option>
            <option value="video">Só vídeos</option>
          </select>
          <Button type="submit" variant="outline">Filtrar</Button>
        </form>
        {podeEditar && (
          <form action={criarPasta} className="ml-auto flex items-center gap-2">
            <input type="hidden" name="pasta" value={atual ?? ""} />
            <input name="nome" placeholder="Nova pasta" maxLength={80} required className={`${input} w-40`} />
            <Button type="submit" variant="outline">Criar pasta</Button>
          </form>
        )}
      </div>

      {subpastas.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {subpastas.map((f) => {
            const fora = descendentes(f.id);
            return (
              <li key={f.id} className="rounded-xl border p-3">
                <a href={`/midia?pasta=${f.id}`} className="flex items-center gap-2 font-medium"><Folder className="size-4" />{f.name}</a>
                {podeEditar && (
                  <details className="pt-2">
                    <summary className="cursor-pointer text-xs text-muted-foreground">Gerenciar</summary>
                    <div className="space-y-2 pt-2">
                      <form action={renomearPasta} className="flex gap-1">
                        <input type="hidden" name="id" value={f.id} /><input type="hidden" name="pasta" value={atual ?? ""} />
                        <input name="nome" defaultValue={f.name} maxLength={80} required className={`${input} min-w-0 flex-1`} />
                        <Button type="submit" size="sm" variant="outline">Renomear</Button>
                      </form>
                      <form action={moverPasta} className="flex gap-1">
                        <input type="hidden" name="id" value={f.id} /><input type="hidden" name="pasta" value={atual ?? ""} />
                        <select name="destino" defaultValue={f.parent_id ?? ""} className={`${input} min-w-0 flex-1`}>
                          <option value="">Raiz</option>
                          {opcoes.filter((o) => !fora.has(o.id)).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                        </select>
                        <Button type="submit" size="sm" variant="outline">Mover</Button>
                      </form>
                      <form action={excluirPasta}>
                        <input type="hidden" name="id" value={f.id} /><input type="hidden" name="pasta" value={atual ?? ""} />
                        <ConfirmButton mensagem={`Excluir a pasta "${f.name}"? Só é possível se ela estiver vazia.`}>Excluir pasta</ConfirmButton>
                      </form>
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form id="lote" action={moverMidia} className="space-y-3">
        <input type="hidden" name="pasta" value={atual ?? ""} />
        {podeEditar && itens.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border p-2 text-sm">
            <span className="text-muted-foreground">Selecionados:</span>
            <select name="destino" className={input}>
              <option value="">Raiz</option>
              {opcoes.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <Button type="submit" size="sm" variant="outline">Mover para a pasta</Button>
            <ConfirmButton formAction={excluirMidia} mensagem="Excluir os arquivos selecionados? Isso também remove o arquivo do armazenamento e não pode ser desfeito.">Excluir selecionados</ConfirmButton>
          </div>
        )}
        {itens.length === 0 ? (
          <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{q || tipo ? "Nada encontrado." : "Nenhum arquivo nesta pasta."}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {itens.map((m) => (
              <li key={m.id} className="overflow-hidden rounded-xl border">
                <div className="relative flex aspect-square items-center justify-center bg-muted">
                  {thumbs.get(m.storage_path) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbs.get(m.storage_path)} alt={m.name} loading="lazy" className="size-full object-cover" />
                  ) : (
                    <FileVideo className="size-8 text-muted-foreground" aria-label={m.kind === "video" ? "Vídeo" : "Imagem"} />
                  )}
                  {podeEditar && <input type="checkbox" name="id" value={m.id} aria-label={`Selecionar ${m.name}`} className="absolute left-2 top-2 size-4" />}
                  {m.status !== "ready" && (
                    <span className={`absolute bottom-1 right-1 rounded px-1.5 text-xs ${m.status === "error" ? "bg-destructive text-white" : "bg-background"}`} title={m.error ?? undefined}>
                      {m.status === "error" ? "Erro" : "Enviando…"}
                    </span>
                  )}
                </div>
                <div className="space-y-0.5 p-2 text-xs">
                  <p className="truncate font-medium" title={m.name}>{m.name}</p>
                  <p className="text-muted-foreground">
                    {[m.width && m.height ? `${m.width}×${m.height}` : "", fmtDur(m.duration_sec), fmtSize(m.size_bytes)].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </form>

      {paginas > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          {pagina > 1 && <a href={href({ pagina: pagina - 1 })} className="underline-offset-4 hover:underline">Anterior</a>}
          <span>Página {pagina} de {paginas}</span>
          {pagina < paginas && <a href={href({ pagina: pagina + 1 })} className="underline-offset-4 hover:underline">Próxima</a>}
        </div>
      )}
    </div>
  );
}
