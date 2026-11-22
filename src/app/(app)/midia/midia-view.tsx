"use client";
import { FileVideo, Folder, FolderOpen, Images, Info, LayoutGrid, List } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { FilterBar, selectClass } from "@/components/app/filter-bar";
import { PageCard } from "@/components/app/page-card";
import { Button } from "@/components/ui/button";
import type { Media, MediaFolder } from "@/lib/db-types";
import { LIMITS, MB, URL_VIDEO_LIMIT } from "@/lib/media-rules";
import { PAGE_SIZES } from "@/lib/table";
import { rangeSelect } from "@/lib/selection";
import { criarPasta, excluirMidia, excluirPasta, moverMidia, moverPasta, renomearPasta } from "./actions";
import { ConfirmButton } from "./confirm-button";
import { Uploader } from "./uploader";

export type MidiaProps = {
  pastas: MediaFolder[]; atual: string | null; itens: Media[]; thumbs: Record<string, string>;
  totais: { arquivos: number; imagens: number; videos: number }; q: string; tipo: "" | "image" | "video";
  pagina: number; paginas: number; por: number; total: number; podeEditar: boolean; erro?: string;
};

const input = "h-8 rounded-lg border border-white/8 bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const fmtSize = (n: number | null) => (n == null ? "—" : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
const fmtDur = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);
const tipoLabel = (m: Media) => (m.kind === "video" ? "Vídeo" : "Imagem");

export function MidiaView(p: MidiaProps) {
  const router = useRouter();
  const [modo, setModo] = useState<"grade" | "lista">("grade");
  const [q, setQ] = useState(p.q);
  const [sel, setSel] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const byId = new Map(p.pastas.map((f) => [f.id, f]));
  const caminho = (fid: string) => { const o: string[] = []; for (let c = byId.get(fid); c && o.length < 50; c = c.parent_id ? byId.get(c.parent_id) : undefined) o.unshift(c.name); return o.join(" / "); };
  const opcoes = p.pastas.map((f) => ({ id: f.id, label: caminho(f.id) })).sort((a, b) => a.label.localeCompare(b.label));
  const atualF = p.atual ? byId.get(p.atual) : undefined;
  const fora = new Set<string>();
  if (atualF) { fora.add(atualF.id); for (let grew = true; grew; ) { grew = false; for (const f of p.pastas) if (f.parent_id && fora.has(f.parent_id) && !fora.has(f.id)) { fora.add(f.id); grew = true; } } }

  const href = (extra: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const base: Record<string, string | number | null> = { pasta: p.atual, q: p.q || null, tipo: p.tipo || null, por: p.por === PAGE_SIZES[0] ? null : p.por, ...extra };
    for (const [k, v] of Object.entries(base)) if (v) u.set(k, String(v));
    return `/midia${u.size ? `?${u}` : ""}`;
  };
  const ordem = p.itens.map((m) => m.id);
  const toggle = (id: string, shift: boolean) => { setSel((s) => rangeSelect(ordem, s, anchor.current, id, shift)); anchor.current = id; };

  const tree = (parent: string | null, depth = 0): React.ReactNode =>
    p.pastas.filter((f) => (f.parent_id ?? null) === parent).map((f) => (
      <li key={f.id}>
        <Link href={href({ pasta: f.id, pagina: null })} style={{ paddingLeft: 8 + depth * 14 }} aria-current={p.atual === f.id ? "page" : undefined}
          className={`flex items-center gap-2 rounded-lg py-1.5 pr-2 text-sm transition-colors hover:bg-muted ${p.atual === f.id ? "bg-primary/10 text-foreground" : "text-muted-foreground"}`}>
          {p.atual === f.id ? <FolderOpen className="size-4 shrink-0" /> : <Folder className="size-4 shrink-0" />}<span className="truncate">{f.name}</span>
        </Link>
        {(() => { const kids = tree(f.id, depth + 1); return Array.isArray(kids) && kids.length ? <ul>{kids}</ul> : null; })()}
      </li>
    ));

  const colunas: Column<Media>[] = [
    {
      id: "nome", header: "Nome", sortable: true, sortValue: (m) => m.name,
      cell: (m) => (
        <div className="flex min-w-48 items-center gap-3">
          <Thumb m={m} thumb={p.thumbs[m.storage_path]} className="size-10 shrink-0 rounded-md" />
          <span className="truncate font-medium" title={m.name}>{m.name}</span>
        </div>
      ),
    },
    { id: "tipo", header: "Tipo", sortable: true, sortValue: (m) => tipoLabel(m), cell: (m) => tipoLabel(m) },
    { id: "dim", header: "Dimensões", defaultVisible: false, cell: (m) => (m.width && m.height ? `${m.width}×${m.height}` : "—") },
    { id: "dur", header: "Duração", defaultVisible: false, cell: (m) => fmtDur(m.duration_sec) || "—" },
    { id: "tam", header: "Tamanho", sortable: true, sortValue: (m) => m.size_bytes, cell: (m) => fmtSize(m.size_bytes) },
    { id: "status", header: "Situação", cell: (m) => (m.status === "ready" ? "Pronto" : m.status === "error" ? <span className="text-destructive" title={m.error ?? undefined}>Erro</span> : "Enviando…") },
  ];

  const pager = p.paginas > 1 && (
    <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
      {p.pagina > 1 && <Link href={href({ pagina: p.pagina - 1 })} className="underline-offset-4 hover:underline">Anterior</Link>}
      <span>Página {p.pagina} de {p.paginas}</span>
      {p.pagina < p.paginas && <Link href={href({ pagina: p.pagina + 1 })} className="underline-offset-4 hover:underline">Próxima</Link>}
    </div>
  );

  return (
    <div className="max-w-7xl space-y-4">
      {p.erro && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{p.erro}</p>}
      <PageCard
        icon={Images} title="Biblioteca de mídia"
        subtitle={`${p.totais.arquivos} arquivos • ${p.totais.imagens} imagens • ${p.totais.videos} vídeos`}
        actions={p.podeEditar && <Uploader pasta={p.atual} />}
      >
        <div className="grid gap-5 lg:grid-cols-[14rem_1fr]">
          <aside className="space-y-3">
            <nav aria-label="Pastas">
              <ul className="space-y-0.5">
                <li>
                  <Link href={href({ pasta: null, pagina: null })} aria-current={!p.atual ? "page" : undefined}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted ${!p.atual ? "bg-primary/10 text-foreground" : "text-muted-foreground"}`}>
                    <Images className="size-4" /> Todas as mídias
                  </Link>
                </li>
                {tree(null)}
              </ul>
            </nav>
            {p.podeEditar && (
              <div className="space-y-2 border-t border-white/8 pt-3 text-sm">
                <form action={criarPasta} className="flex gap-1">
                  <input type="hidden" name="pasta" value={p.atual ?? ""} />
                  <input name="nome" placeholder={atualF ? `Nova pasta em ${atualF.name}` : "Nova pasta"} maxLength={80} required aria-label="Nome da nova pasta" className={`${input} min-w-0 flex-1`} />
                  <Button type="submit" size="sm" variant="outline">Criar</Button>
                </form>
                {atualF && (
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">Gerenciar “{atualF.name}”</summary>
                    <div className="space-y-2 pt-2">
                      <form action={renomearPasta} className="flex gap-1">
                        <input type="hidden" name="id" value={atualF.id} /><input type="hidden" name="pasta" value={atualF.id} />
                        <input name="nome" defaultValue={atualF.name} maxLength={80} required aria-label="Novo nome da pasta" className={`${input} min-w-0 flex-1`} />
                        <Button type="submit" size="sm" variant="outline">Renomear</Button>
                      </form>
                      <form action={moverPasta} className="flex gap-1">
                        <input type="hidden" name="id" value={atualF.id} /><input type="hidden" name="pasta" value={atualF.id} />
                        <select name="destino" defaultValue={atualF.parent_id ?? ""} aria-label="Mover pasta para" className={`${input} min-w-0 flex-1`}>
                          <option value="">Raiz</option>
                          {opcoes.filter((o) => !fora.has(o.id)).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                        </select>
                        <Button type="submit" size="sm" variant="outline">Mover</Button>
                      </form>
                      <form action={excluirPasta}>
                        <input type="hidden" name="id" value={atualF.id} /><input type="hidden" name="pasta" value={atualF.parent_id ?? ""} />
                        <ConfirmButton mensagem={`Excluir a pasta "${atualF.name}"? Só é possível se ela estiver vazia.`}>Excluir pasta</ConfirmButton>
                      </form>
                    </div>
                  </details>
                )}
              </div>
            )}
          </aside>

          <div className="min-w-0 space-y-4">
            <p className="flex items-start gap-2 rounded-lg bg-primary/10 p-3 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                Imagens JPG, PNG ou WEBP até {LIMITS.image / MB} MB. Vídeos MP4 ou MOV até {LIMITS.video / MB / 1024} GB no envio direto; por link, vídeos até {URL_VIDEO_LIMIT / MB} MB.
              </span>
            </p>

            <form onSubmit={(e) => { e.preventDefault(); router.push(href({ q: q.trim().slice(0, 80) || null, pagina: null })); }}>
              <FilterBar value={q} onChange={setQ} placeholder="Buscar por nome (em toda a biblioteca)">
                <select aria-label="Tipo" className={selectClass} value={p.tipo} onChange={(e) => router.push(href({ tipo: e.target.value || null, pagina: null }))}>
                  <option value="">Todos os tipos</option>
                  <option value="image">Imagens</option>
                  <option value="video">Vídeos</option>
                </select>
                <select aria-label="Itens por página" className={selectClass} value={p.por} onChange={(e) => router.push(href({ por: Number(e.target.value), pagina: null }))}>
                  {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} por página</option>)}
                </select>
                <div className="flex rounded-lg border border-white/8 p-0.5" role="group" aria-label="Modo de exibição">
                  {([["grade", "Grade", LayoutGrid], ["lista", "Lista", List]] as const).map(([id, label, Icon]) => (
                    <Button key={id} type="button" size="sm" variant={modo === id ? "secondary" : "ghost"} aria-pressed={modo === id} onClick={() => setModo(id)}><Icon /> {label}</Button>
                  ))}
                </div>
              </FilterBar>
            </form>

            <form id="lote" action={moverMidia} className="space-y-3">
              <input type="hidden" name="pasta" value={p.atual ?? ""} />
              {sel.map((id) => <input key={id} type="hidden" name="id" value={id} />)}
              {p.podeEditar && sel.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/8 p-2 text-sm">
                  <span className="text-muted-foreground">{sel.length} {sel.length === 1 ? "selecionado" : "selecionados"}</span>
                  <select name="destino" aria-label="Pasta de destino" className={input}>
                    <option value="">Raiz</option>
                    {opcoes.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                  <Button type="submit" size="sm" variant="outline">Mover para a pasta</Button>
                  <ConfirmButton formAction={excluirMidia} mensagem="Excluir os arquivos selecionados? Isso também remove o arquivo do armazenamento e não pode ser desfeito.">Excluir selecionados</ConfirmButton>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSel([])}>Limpar</Button>
                </div>
              )}

              {!p.itens.length ? (
                <EmptyState icon={Images} title={p.q || p.tipo ? "Nada encontrado" : "Nenhum arquivo aqui"} text={p.q || p.tipo ? "Tente outra busca ou tipo." : "Use “Enviar mídia” ou “Google Drive” para adicionar arquivos."} />
              ) : modo === "grade" ? (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                  {p.itens.map((m) => (
                    <li key={m.id} className={`overflow-hidden rounded-xl border bg-background/40 transition-colors ${sel.includes(m.id) ? "border-primary" : "border-white/8 hover:border-white/15"}`}>
                      <div className="relative">
                        <Thumb m={m} thumb={p.thumbs[m.storage_path]} className="aspect-square w-full" />
                        {p.podeEditar && (
                          <input
                            type="checkbox" aria-label={`Selecionar ${m.name}`} checked={sel.includes(m.id)} onChange={() => {}}
                            onClick={(e) => toggle(m.id, e.shiftKey)} className="absolute left-2 top-2 size-4"
                          />
                        )}
                        {m.status !== "ready" && (
                          <span className={`absolute bottom-1 right-1 rounded px-1.5 text-xs ${m.status === "error" ? "bg-destructive text-white" : "bg-background"}`} title={m.error ?? undefined}>
                            {m.status === "error" ? "Erro" : "Enviando…"}
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5 p-2 text-xs">
                        <p className="truncate font-medium" title={m.name}>{m.name}</p>
                        <p className="text-muted-foreground">{tipoLabel(m)} · {fmtSize(m.size_bytes)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <DataTable id="midia" columns={colunas} rows={p.itens} rowKey={(m) => m.id} selectable={p.podeEditar} selected={sel} onSelectedChange={setSel} hidePager />
              )}
            </form>
            {pager}
          </div>
        </div>
      </PageCard>
    </div>
  );
}

function Thumb({ m, thumb, className }: { m: Media; thumb?: string; className: string }) {
  return (
    <span className={`flex items-center justify-center overflow-hidden bg-muted ${className}`}>
      {thumb
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={thumb} alt={m.name} loading="lazy" className="size-full object-cover" />
        : <FileVideo className="size-6 text-muted-foreground" aria-label={tipoLabel(m)} />}
    </span>
  );
}
