"use client";
import { Eye, FileVideo, Folder, FolderOpen, FolderPlus, Images, Info, LayoutGrid, List, PanelLeft, Pencil, RefreshCw, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Modal } from "@/components/app/modal";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Button } from "@/components/ui/button";
import type { Media, MediaFolder } from "@/lib/db-types";
import { LIMITS, MB, tamanho, URL_VIDEO_LIMIT } from "@/lib/media-rules";
import { PAGE_SIZES } from "@/lib/table";
import { rangeSelect } from "@/lib/selection";
import { criarPasta, excluirMidia, excluirPasta, moverMidia, moverPasta, renomearMidia, renomearPasta } from "./actions";
import { ConfirmButton } from "./confirm-button";
import { Preview } from "./preview";
import { Uploader } from "./uploader";
import { Select } from "@/components/app/select";
import { toast } from "sonner";

export type MidiaProps = {
  pastas: MediaFolder[]; atual: string | null; sem: boolean; sub: boolean; itens: Media[]; thumbs: Record<string, string>;
  totais: { arquivos: number; imagens: number; videos: number }; q: string; tipo: "" | "image" | "video";
  pagina: number; paginas: number; por: number; total: number; podeEditar: boolean; erro?: string;
};

const input = "h-8 rounded-lg border border-white/8 bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const fmtDur = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);
const tipoLabel = (m: Media) => (m.kind === "video" ? "Vídeo" : "Imagem");
const detalhes = (m: Media) => [tipoLabel(m), m.width && m.height ? `${m.width} × ${m.height}` : null, fmtDur(m.duration_sec) || null, tamanho(m.size_bytes), m.status === "error" ? "Erro" : m.status !== "ready" ? "Enviando…" : null].filter(Boolean).join(" · ");
const pgBtn = "inline-flex h-8 w-[100px] items-center justify-center rounded-lg border border-border bg-secondary text-sm hover:bg-muted";
const navItem = (ativo: boolean) => `flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors ${ativo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`;

export function MidiaView(p: MidiaProps) {
  const router = useRouter();
  const [modo, setModo] = useState<"grade" | "lista">("lista");
  const [q, setQ] = useState(p.q);
  const [sel, setSel] = useState<string[]>([]);
  const [painel, setPainel] = useState(true);
  const [nova, setNova] = useState(false);
  const [ver, setVer] = useState<Media | null>(null);
  const [ren, setRen] = useState<Media | null>(null);
  const [nome, setNome] = useState("");
  const [renBusy, setRenBusy] = useState(false);
  const [renErro, setRenErro] = useState<string | null>(null);
  const salvarNome = async () => {
    if (!ren) return;
    setRenBusy(true); setRenErro(null);
    const r = await renomearMidia(ren.id, nome);
    setRenBusy(false);
    if (r.ok) { setRen(null); toast.success("Mídia renomeada"); router.refresh(); } else setRenErro(r.error);
  };
  const anchor = useRef<string | null>(null);
  const byId = new Map(p.pastas.map((f) => [f.id, f]));
  const caminho = (fid: string) => { const o: string[] = []; for (let c = byId.get(fid); c && o.length < 50; c = c.parent_id ? byId.get(c.parent_id) : undefined) o.unshift(c.name); return o.join(" / "); };
  const opcoes = p.pastas.map((f) => ({ id: f.id, label: caminho(f.id) })).sort((a, b) => a.label.localeCompare(b.label));
  const atualF = p.atual ? byId.get(p.atual) : undefined;
  const fora = new Set<string>();
  if (atualF) { fora.add(atualF.id); for (let grew = true; grew; ) { grew = false; for (const f of p.pastas) if (f.parent_id && fora.has(f.parent_id) && !fora.has(f.id)) { fora.add(f.id); grew = true; } } }
  const aninhadas = p.pastas.some((f) => f.parent_id);

  const href = (extra: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const base: Record<string, string | number | null> = { pasta: p.sem ? "sem" : p.atual, sub: p.sub ? 1 : null, q: p.q || null, tipo: p.tipo || null, por: p.por === PAGE_SIZES[0] ? null : p.por, ...extra };
    for (const [k, v] of Object.entries(base)) if (v) u.set(k, String(v));
    return `/midia${u.size ? `?${u}` : ""}`;
  };
  const ordem = p.itens.map((m) => m.id);
  const toggle = (id: string, shift: boolean) => { setSel((s) => rangeSelect(ordem, s, anchor.current, id, shift)); anchor.current = id; };

  const tree = (parent: string | null, depth = 0): React.ReactNode =>
    p.pastas.filter((f) => (f.parent_id ?? null) === parent).map((f) => (
      <li key={f.id}>
        <Link href={href({ pasta: f.id, pagina: null })} style={{ marginLeft: depth * 14 }} aria-current={p.atual === f.id ? "page" : undefined} className={navItem(p.atual === f.id)}>
          {p.atual === f.id ? <FolderOpen className="size-4 shrink-0" /> : <Folder className="size-4 shrink-0" />}<span className="truncate">{f.name}</span>
        </Link>
        {(() => { const kids = tree(f.id, depth + 1); return Array.isArray(kids) && kids.length ? <ul>{kids}</ul> : null; })()}
      </li>
    ));

  const de = p.total ? (p.pagina - 1) * p.por + 1 : 0;
  const ate = Math.min(p.total, p.pagina * p.por);
  const pager = (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>Mostrando {de}-{ate} de {p.total}</span>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2">Exibir:
          <Select aria-label="Itens por página" className={`${selectClass} h-8 w-20`} value={p.por} onChange={(e) => router.push(href({ por: Number(e.target.value), pagina: null }))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>
        <div className="flex items-center gap-3">
          {p.pagina > 1 ? <Link href={href({ pagina: p.pagina - 1 })} className={pgBtn}>Anterior</Link> : <span className={`${pgBtn} opacity-50`}>Anterior</span>}
          <span>{p.pagina} de {p.paginas}</span>
          {p.pagina < p.paginas ? <Link href={href({ pagina: p.pagina + 1 })} className={pgBtn}>Próxima</Link> : <span className={`${pgBtn} opacity-50`}>Próxima</span>}
        </div>
      </div>
    </div>
  );

  const pilula = p.sem ? "Sem pasta" : atualF ? caminho(atualF.id) : "Todas as mídias";

  return (
    <div className="space-y-3">
      {p.erro && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{p.erro}</p>}
      <h1 className="sr-only">Biblioteca de mídia</h1>
      <div className={`grid min-h-[calc(100dvh-9rem)] overflow-hidden rounded-2xl border border-border bg-card ${painel ? "lg:grid-cols-[260px_1fr]" : ""}`}>
        {painel && (
          <aside className="flex min-w-0 flex-col border-b border-border lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between px-4 py-3">
              <h2 className="text-sm font-semibold">Pastas</h2>
              {p.podeEditar && <Button type="button" variant="ghost" size="icon-sm" title="Nova pasta" aria-label="Nova pasta" onClick={() => setNova((v) => !v)}><FolderPlus /></Button>}
            </div>
            <div className="flex-1 space-y-3 px-3">
              <nav aria-label="Pastas">
                <ul className="space-y-0.5">
                  <li><Link href={href({ pasta: null, pagina: null })} aria-current={!p.atual && !p.sem ? "page" : undefined} className={navItem(!p.atual && !p.sem)}><Images className="size-4" /> Todas as mídias</Link></li>
                  <li><Link href={href({ pasta: "sem", pagina: null })} aria-current={p.sem ? "page" : undefined} className={navItem(p.sem)}><Folder className="size-4" /> Sem pasta</Link></li>
                  {tree(null)}
                </ul>
              </nav>
              {!p.pastas.length && (
                <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
                  <Folder className="size-8" />
                  <p>Nenhuma pasta criada</p>
                  {p.podeEditar && <button type="button" onClick={() => setNova(true)} className="text-primary hover:underline">Criar primeira pasta</button>}
                </div>
              )}
              {p.podeEditar && nova && (
                <form action={criarPasta} className="flex gap-1">
                  <input type="hidden" name="pasta" value={p.atual ?? ""} />
                  <input name="nome" autoFocus placeholder={atualF ? `Nova pasta em ${atualF.name}` : "Nova pasta"} maxLength={80} required aria-label="Nome da nova pasta" className={`${input} min-w-0 flex-1`} />
                  <Button type="submit" size="sm" variant="outline">Criar</Button>
                </form>
              )}
              {p.podeEditar && atualF && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-xs text-muted-foreground">Gerenciar “{atualF.name}”</summary>
                  <div className="space-y-2 pt-2">
                    <form action={renomearPasta} className="flex gap-1">
                      <input type="hidden" name="id" value={atualF.id} /><input type="hidden" name="pasta" value={atualF.id} />
                      <input name="nome" defaultValue={atualF.name} maxLength={80} required aria-label="Novo nome da pasta" className={`${input} min-w-0 flex-1`} />
                      <Button type="submit" size="sm" variant="outline">Renomear</Button>
                    </form>
                    <form action={moverPasta} className="flex gap-1">
                      <input type="hidden" name="id" value={atualF.id} /><input type="hidden" name="pasta" value={atualF.id} />
                      <Select name="destino" defaultValue={atualF.parent_id ?? ""} aria-label="Mover pasta para" className={`${input} min-w-0 flex-1`}>
                        <option value="">Raiz</option>
                        {opcoes.filter((o) => !fora.has(o.id)).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </Select>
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
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
              {aninhadas ? (
                <Link href={href({ sub: p.sub ? null : 1, pagina: null })} role="switch" aria-checked={p.sub} className="flex items-center gap-2">
                  <span className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${p.sub ? "bg-primary" : "bg-muted"}`}><span className={`size-3 rounded-full bg-white transition-transform ${p.sub ? "translate-x-3" : ""}`} /></span>
                  Incluir subpastas
                </Link>
              ) : <span />}
              <span className="flex items-center gap-1"><Folder className="size-3.5" /> {p.pastas.length} {p.pastas.length === 1 ? "pasta" : "pastas"}</span>
            </div>
          </aside>
        )}

        <div className="min-w-0 space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Recolher painel" aria-label="Recolher painel de pastas" aria-pressed={!painel} onClick={() => setPainel((v) => !v)}><PanelLeft /></Button>
              <span className="inline-flex h-8 min-w-[141px] items-center gap-2 rounded-lg bg-muted px-3 text-sm"><Images className="size-4 text-muted-foreground" />{pilula}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Atualizar" aria-label="Atualizar" onClick={() => router.refresh()}><RefreshCw /></Button>
              {p.podeEditar && <Uploader pasta={p.atual} compact />}
            </div>
          </div>

          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); router.push(href({ q: q.trim().slice(0, 80) || null, pagina: null })); }}>
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar..." aria-label="Buscar por nome (em toda a biblioteca)" className={`${input} w-full pl-9`} />
            </div>
            <Select aria-label="Tipo" className={`${selectClass} h-8 w-[130px]`} value={p.tipo} onChange={(e) => router.push(href({ tipo: e.target.value || null, pagina: null }))}>
              <option value="">Todos</option>
              <option value="image">Imagens</option>
              <option value="video">Vídeos</option>
            </Select>
            <div className="flex overflow-hidden rounded-lg border border-white/8" role="group" aria-label="Modo de exibição">
              {([["grade", "Grade", LayoutGrid], ["lista", "Lista", List]] as const).map(([id, label, Icon]) => (
                <Button key={id} type="button" size="icon-sm" className="h-8 w-9 rounded-none" title={label} aria-label={label} variant={modo === id ? "default" : "ghost"} aria-pressed={modo === id} onClick={() => setModo(id)}><Icon /></Button>
              ))}
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border py-1.5 text-xs text-muted-foreground">
            <span>{plural(p.totais.arquivos, "arquivo", "arquivos")} · {plural(p.totais.imagens, "imagem", "imagens")} · {plural(p.totais.videos, "vídeo", "vídeos")}</span>
            {p.podeEditar && <span>Clique na caixa para selecionar · Shift+clique para vários</span>}
          </div>

          <p className="flex h-[42px] items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 text-xs text-muted-foreground">
            <Info className="size-4 shrink-0 text-primary" />
            <span>Limites de envio: imagens JPG, PNG ou WEBP até {LIMITS.image / MB} MB; vídeos MP4 ou MOV até {LIMITS.video / MB / 1024} GB no envio direto e até {URL_VIDEO_LIMIT / MB} MB por link.</span>
          </p>

          {pager}

          <form id="lote" action={moverMidia} className="space-y-3">
            <input type="hidden" name="pasta" value={p.atual ?? ""} />
            {sel.map((id) => <input key={id} type="hidden" name="id" value={id} />)}
            {p.podeEditar && sel.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/8 p-2 text-sm">
                <span className="text-muted-foreground">{sel.length} {sel.length === 1 ? "selecionado" : "selecionados"}</span>
                <Select name="destino" aria-label="Pasta de destino" className={input}>
                  <option value="">Raiz</option>
                  {opcoes.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </Select>
                <Button type="submit" size="sm" variant="outline">Mover para a pasta</Button>
                <ConfirmButton formAction={excluirMidia} mensagem="Excluir os arquivos selecionados? Isso também remove o arquivo do armazenamento e não pode ser desfeito.">Excluir selecionados</ConfirmButton>
                <Button type="button" size="sm" variant="ghost" onClick={() => setSel([])}>Limpar</Button>
              </div>
            )}

            {!p.itens.length ? (
              <EmptyState icon={Images} title={p.q || p.tipo ? "Nada encontrado" : "Nenhum arquivo aqui"} text={p.q || p.tipo ? "Tente outra busca ou tipo." : "Use “Upload” ou “Google Drive” para adicionar arquivos."} />
            ) : modo === "grade" ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                {p.itens.map((m) => (
                  <li key={m.id} className={`overflow-hidden rounded-xl border bg-background/40 transition-colors ${sel.includes(m.id) ? "border-primary" : "border-white/8 hover:border-white/15"}`}>
                    <div className="relative">
                      <Thumb m={m} thumb={p.thumbs[m.storage_path]} className="aspect-square w-full" />
                      {p.podeEditar && (
                        <input type="checkbox" aria-label={`Selecionar ${m.name}`} checked={sel.includes(m.id)} onChange={() => {}} onClick={(e) => toggle(m.id, e.shiftKey)} className="absolute left-2 top-2 size-4" />
                      )}
                      {m.status !== "ready" && (
                        <span className={`absolute bottom-1 right-1 rounded px-1.5 text-xs ${m.status === "error" ? "bg-destructive text-white" : "bg-background"}`} title={m.error ?? undefined}>
                          {m.status === "error" ? "Erro" : "Enviando…"}
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5 p-2 text-xs">
                      <p className="truncate font-medium" title={m.name}>{m.name}</p>
                      <p className="text-muted-foreground">{tipoLabel(m)} · {tamanho(m.size_bytes)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="space-y-1 rounded-xl bg-card p-3">
                {p.itens.map((m) => (
                  <li key={m.id} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 ${sel.includes(m.id) ? "bg-primary/10" : "hover:bg-muted/40"}`}>
                    {p.podeEditar && <input type="checkbox" aria-label={`Selecionar ${m.name}`} checked={sel.includes(m.id)} onChange={() => {}} onClick={(e) => toggle(m.id, e.shiftKey)} className="size-4 shrink-0" />}
                    <Thumb m={m} thumb={p.thumbs[m.storage_path]} className="size-10 shrink-0 rounded-md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold" title={m.name}>{m.name}</p>
                      <p className="truncate text-xs text-muted-foreground" title={m.error ?? undefined}>{detalhes(m)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {p.thumbs[m.storage_path] && (
                        <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Ver" aria-label={`Ver ${m.name}`} onClick={() => setVer(m)}><Eye /></Button>
                      )}
                      {p.podeEditar && <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Renomear" aria-label={`Renomear ${m.name}`} onClick={() => { setNome(m.name); setRenErro(null); setRen(m); }}><Pencil /></Button>}
                      {p.podeEditar && <ConfirmButton icon form={`del-${m.id}`} title="Excluir" mensagem={`Excluir "${m.name}"? Isso também remove o arquivo do armazenamento e não pode ser desfeito.`}><Trash2 /></ConfirmButton>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </form>
          {/* um formulário por linha, fora do lote, para excluir só aquele arquivo */}
          {p.podeEditar && modo === "lista" && p.itens.map((m) => (
            <form key={m.id} id={`del-${m.id}`} action={excluirMidia}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="pasta" value={p.atual ?? ""} /></form>
          ))}
          {pager}
        </div>
      </div>
      <Modal open={!!ren} onClose={() => setRen(null)} title="Renomear arquivo" className="max-w-md" finishLabel="Salvar" busy={renBusy} error={renErro} finishDisabled={!nome.trim()} onFinish={salvarNome}>
        <input data-autofocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} aria-label="Novo nome do arquivo" className={`${input} h-9 w-full`} />
      </Modal>
      {ver && p.thumbs[ver.storage_path] && <Preview m={ver} url={p.thumbs[ver.storage_path]} onClose={() => setVer(null)} />}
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
