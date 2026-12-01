"use client";
import { ContextMenu } from "@base-ui/react/context-menu";
import { ChevronRight, FileVideo, Folder, FolderOpen, Images, LayoutGrid, List, PanelLeft, RefreshCw, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Button } from "@/components/ui/button";
import type { Media, MediaFolder } from "@/lib/db-types";
import { alturaPasta, LIMITS, MAX_NIVEIS_PASTA, MB, nivelPasta } from "@/lib/media-rules";
import { PAGE_SIZES } from "@/lib/table";
import { rangeSelect } from "@/lib/selection";
import { criarPasta, excluirMidia, excluirPasta, midiasDaPasta, moverMidia, moverPasta, renomearMidia, renomearPasta } from "./actions";
import { ConfirmButton } from "./confirm-button";
import { caixa as caixaSel, CartaoMidia, mb } from "./cartao-midia";
import { DetalhesMidia } from "./detalhes-midia";
import { Visualizador } from "../criar-campanha/steps/visualizador";
import type { MediaOpt } from "../criar-campanha/types";
import { Uploader } from "./uploader";
import { Select } from "@/components/app/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { IconCalendar, IconCheck, IconEye, IconFolder, IconHome, IconInfoCircle, IconPhoto, IconTrash, IconX } from "@/components/icons/tabler";
import { IconStarFilled } from "@/components/icons/tabler-conexoes";
import { IconStar } from "@/components/icons/tabler-midia-criar";
import { INDISPONIVEL, SeloIndisponivel } from "@/components/indisponivel";
import { IconEdit, IconFolderPlus, IconFolderSymlink, IconFolderUp, IconPencil, IconRocket, IconSquare, IconVideo } from "@/components/icons/tabler-midia";

export type MidiaProps = {
  pastas: MediaFolder[]; atual: string | null; sem: boolean; sub: boolean; itens: Media[];
  thumbs: Record<string, string>; // URL assinada por storage_path (imagens e vídeos prontos)
  envio: Record<string, string>; uso: Record<string, number>; // "Enviado em" e "Uso" por id da mídia
  totais: { arquivos: number; imagens: number; videos: number }; q: string; tipo: "" | "image" | "video";
  pagina: number; paginas: number; por: number; total: number; podeEditar: boolean; erro?: string;
};

const input = "h-8 rounded-lg border border-white/8 bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const fmtDur = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);
const tipoLabel = (m: Media) => (m.kind === "video" ? "Vídeo" : "Imagem");
// "29/11/2026, 15:31:49", como na referência
const fmtCurto = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" });
const aviso = (m: Media) => (m.status === "error" ? "Erro" : "Enviando…");
const pgBtn = "inline-flex h-8 w-[100px] items-center justify-center rounded-lg border border-border bg-secondary text-sm hover:bg-muted";
// menu de contexto da pasta: mesma caixa e opção dos menus da Fila
const caixa = "origin-[var(--transform-origin)] rounded-[8px] border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none transition-[opacity,scale] duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0";
const opcao = "flex cursor-pointer select-none items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 [&_svg]:size-4";
const ARRASTO = "application/x-adsforge-midia"; // ids das mídias arrastadas para uma pasta
const ASSISTENTE = "adsforge:criar-campanha"; // formulário do assistente guardado no navegador
const LIMITE_NIVEIS = `Limite de ${MAX_NIVEIS_PASTA} níveis de pasta atingido`;
const navItem = (ativo: boolean) => `flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors ${ativo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`;

export function MidiaView(p: MidiaProps) {
  const router = useRouter();
  const [modo, setModo] = useState<"grade" | "lista">("lista");
  const [q, setQ] = useState(p.q);
  const [sel, setSel] = useState<string[]>([]);
  const [painel, setPainel] = useState(true);
  const [nova, setNova] = useState(false);
  const [tela, setTela] = useState<number | null>(null); // visualizador em tela cheia (índice nas imagens da página)
  const [det, setDet] = useState<MediaOpt | null>(null); // janela Visualizar / Editar detalhes
  const [ren, setRen] = useState<Media | null>(null);
  const [nome, setNome] = useState("");
  const [renBusy, setRenBusy] = useState(false);
  const [renErro, setRenErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ tipo: "sub" | "ren"; id: string } | null>(null); // nova subpasta / renomear, na própria árvore
  const [campo, setCampo] = useState("");
  const [apagar, setApagar] = useState<MediaFolder | null>(null);
  const [destLote, setDestLote] = useState(""); // destino de "Mover para pasta" na barra de seleção
  const [, startTransition] = useTransition();
  // chama uma action de formulário (que redireciona de volta) sem um <form> na tela
  const rodar = (acao: (fd: FormData) => Promise<void>, dados: Record<string, string | string[]>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(dados)) for (const x of [v].flat()) fd.append(k, x);
    startTransition(() => acao(fd));
  };
  // o assistente restaura o formulário guardado e abre na etapa Criativos: entra com estes arquivos já escolhidos
  const abrirAssistente = (ids: string[]) => {
    let s: { cfg?: Record<string, unknown> } | null = null;
    try { s = JSON.parse(localStorage.getItem(ASSISTENTE) ?? "null"); } catch { /* guardado inválido: começa do zero */ }
    localStorage.setItem(ASSISTENTE, JSON.stringify({ ...s, cfg: { ...s?.cfg, creatives: ids } }));
    router.push("/criar-campanha");
  };
  const salvarNome = async () => {
    if (!ren) return;
    setRenBusy(true); setRenErro(null);
    const r = await renomearMidia(ren.id, nome);
    setRenBusy(false);
    if (r.ok) { setRen(null); toast.success("Mídia renomeada"); router.refresh(); } else setRenErro(r.error);
  };
  const abrirRen = (m: Media) => { setNome(m.name); setRenErro(null); setRen(m); };
  // a mesma forma do passo 1 do assistente, para o cartão, a janela de detalhes e o visualizador
  const opts: MediaOpt[] = p.itens.map((m) => ({ id: m.id, name: m.name, kind: m.kind, thumb: m.kind === "image" ? p.thumbs[m.storage_path] ?? null : null, ready: m.status === "ready", width: m.width, height: m.height, sizeBytes: m.size_bytes, mimeType: m.mime_type }));
  const vistas = opts.filter((o) => o.thumb);
  const urlDe = (mid: string) => { const m = p.itens.find((x) => x.id === mid); return m ? p.thumbs[m.storage_path] ?? null : null; };
  const anchor = useRef<string | null>(null);
  const byId = new Map(p.pastas.map((f) => [f.id, f]));
  const caminho = (fid: string) => { const o: string[] = []; for (let c = byId.get(fid); c && o.length < 50; c = c.parent_id ? byId.get(c.parent_id) : undefined) o.unshift(c.name); return o.join(" / "); };
  const opcoes = p.pastas.map((f) => ({ id: f.id, label: caminho(f.id) })).sort((a, b) => a.label.localeCompare(b.label));
  const atualF = p.atual ? byId.get(p.atual) : undefined;
  // a pasta e as subpastas dela (não podem ser destino da própria pasta)
  const fora = (fid: string) => { const s = new Set([fid]); for (let grew = true; grew; ) { grew = false; for (const f of p.pastas) if (f.parent_id && s.has(f.parent_id) && !s.has(f.id)) { s.add(f.id); grew = true; } } return s; };
  const aninhadas = p.pastas.some((f) => f.parent_id);

  const href = (extra: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const base: Record<string, string | number | null> = { pasta: p.sem ? "sem" : p.atual, sub: p.sub ? 1 : null, q: p.q || null, tipo: p.tipo || null, por: p.por === PAGE_SIZES[0] ? null : p.por, ...extra };
    for (const [k, v] of Object.entries(base)) if (v) u.set(k, String(v));
    return `/midia${u.size ? `?${u}` : ""}`;
  };
  const ordem = p.itens.map((m) => m.id);
  const toggle = (id: string, shift: boolean) => { setSel((s) => rangeSelect(ordem, s, anchor.current, id, shift)); anchor.current = id; };
  // arrastar um arquivo (ou a seleção, se ele estiver nela) sobre uma pasta do painel move para ela
  const arrastavel = (id: string) => p.podeEditar ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(ARRASTO, JSON.stringify(sel.includes(id) ? sel : [id])); e.dataTransfer.effectAllowed = "move"; },
  } : {};
  // como na referência, soltar mídia não acende contorno; a seleção é limpa depois de mover
  const soltavel = (destino: string | null) => p.podeEditar ? {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(ARRASTO)) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => {
      const ids = e.dataTransfer.getData(ARRASTO);
      if (!ids) return;
      e.preventDefault();
      rodar(moverMidia, { id: JSON.parse(ids) as string[], destino: destino ?? "", pasta: p.atual ?? "" });
      setSel([]);
    },
  } : {};
  const prontos = p.itens.filter((m) => sel.includes(m.id) && m.status === "ready").map((m) => m.id);
  const fecharEdicao = () => { setEditando(null); setCampo(""); };
  const concluirEdicao = (f: MediaFolder) => {
    const nome = campo.trim();
    if (editando?.tipo === "sub" && nome) rodar(criarPasta, { nome, pai: f.id, pasta: p.atual ?? "" });
    if (editando?.tipo === "ren" && nome && nome !== f.name) rodar(renomearPasta, { id: f.id, nome, pasta: p.atual ?? "" });
    fecharEdicao();
  };
  const teclas = (f: MediaFolder) => (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); concluirEdicao(f); } if (e.key === "Escape") fecharEdicao(); };
  // pastas na ordem da árvore, com o nível (raiz = 1) para o recuo do submenu "Mover para"
  const emOrdem = (parent: string | null = null, nivel = 1): { f: MediaFolder; nivel: number }[] =>
    p.pastas.filter((f) => (f.parent_id ?? null) === parent).flatMap((f) => [{ f, nivel }, ...emOrdem(f.id, nivel + 1)]);
  const criarComPasta = async (f: MediaFolder) => {
    const { ids, total } = await midiasDaPasta(f.id, p.sub);
    if (!ids.length) return void toast.error("Nenhuma mídia pronta nesta pasta");
    if (total > ids.length) toast.warning(`A campanha começou com ${ids.length} de ${total} mídias prontas da pasta. Escolha o restante na etapa de criativos.`);
    abrirAssistente(ids);
  };
  const botaoMini = "size-5 shrink-0 border-0 [&_svg]:size-3";
  const editarNaArvore = useRef(false); // o menu não devolve o foco quando abre um campo na árvore

  const tree = (parent: string | null, depth = 0): React.ReactNode =>
    p.pastas.filter((f) => (f.parent_id ?? null) === parent).map((f) => {
      const cheia = nivelPasta(p.pastas, f.id) >= MAX_NIVEIS_PASTA;
      const renomeando = editando?.tipo === "ren" && editando.id === f.id;
      const abrirSub = () => { if (!cheia) { setCampo(""); setEditando({ tipo: "sub", id: f.id }); } };
      const icone = p.atual === f.id ? <FolderOpen className="size-4 shrink-0" /> : <Folder className="size-4 shrink-0" />;
      // a linha é a área de soltar; o link navega e os botões de passar o mouse (ou de foco) ficam ao lado dele
      const linha = (
        <div style={{ marginLeft: depth * 14 }} className={cn("group", navItem(p.atual === f.id))} {...soltavel(f.id)}>
          {renomeando ? (
            <span className="flex min-w-0 flex-1 items-center gap-1">
              {icone}
              <input autoFocus value={campo} onChange={(e) => setCampo(e.target.value)} onKeyDown={teclas(f)} maxLength={80} aria-label="Nome da pasta" className={cn(input, "h-6 min-w-0 flex-1 px-1 py-0 text-foreground")} />
              <Button type="button" size="icon" variant="ghost" className={botaoMini} aria-label="Confirmar" onClick={() => concluirEdicao(f)}><IconCheck /></Button>
              <Button type="button" size="icon" variant="ghost" className={botaoMini} aria-label="Cancelar" onClick={fecharEdicao}><IconX /></Button>
            </span>
          ) : (
            <Link href={href({ pasta: f.id, pagina: null })} aria-current={p.atual === f.id ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {icone}<span className="truncate">{f.name}</span>
            </Link>
          )}
          {p.podeEditar && !renomeando && (
            <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              <Button type="button" size="icon" variant="ghost" className={botaoMini} disabled={cheia} title={cheia ? LIMITE_NIVEIS : `Nova subpasta em ${f.name}`} aria-label={`Nova subpasta em ${f.name}`} onClick={abrirSub}><IconFolderPlus /></Button>
              <Button type="button" size="icon" variant="ghost" className={cn(botaoMini, "text-red-500 hover:text-red-600")} title={`Excluir pasta ${f.name}`} aria-label={`Excluir pasta ${f.name}`} onClick={() => setApagar(f)}><IconTrash /></Button>
            </span>
          )}
        </div>
      );
      const destinos = emOrdem().filter((d) => !fora(f.id).has(d.f.id) && d.f.id !== f.parent_id);
      const altura = alturaPasta(p.pastas, f.id);
      return (
        <li key={f.id}>
          {/* botão direito na pasta: o menu da referência */}
          {p.podeEditar ? (
            <ContextMenu.Root>
              <ContextMenu.Trigger>{linha}</ContextMenu.Trigger>
              <ContextMenu.Portal>
                <ContextMenu.Positioner className="z-50 outline-none">
                  <ContextMenu.Popup className={cn(caixa, "w-56")} finalFocus={() => { const volta = !editarNaArvore.current; editarNaArvore.current = false; return volta; }}>
                    <ContextMenu.Item className={opcao} onClick={() => void criarComPasta(f)}><IconRocket />Criar campanha com mídias</ContextMenu.Item>
                    <ContextMenu.Separator className="-mx-1 my-1 h-px bg-border" />
                    <ContextMenu.Item className={opcao} disabled={cheia} title={cheia ? LIMITE_NIVEIS : undefined} onClick={() => { editarNaArvore.current = true; abrirSub(); }}><IconFolderPlus />Nova subpasta</ContextMenu.Item>
                    <ContextMenu.Item className={opcao} onClick={() => { editarNaArvore.current = true; setCampo(f.name); setEditando({ tipo: "ren", id: f.id }); }}><IconEdit />Renomear</ContextMenu.Item>
                    <ContextMenu.SubmenuRoot>
                      <ContextMenu.SubmenuTrigger className={opcao}><IconFolderSymlink />Mover para<ChevronRight className="ml-auto" /></ContextMenu.SubmenuTrigger>
                      <ContextMenu.Portal>
                        <ContextMenu.Positioner className="z-50 outline-none">
                          <ContextMenu.Popup className={cn(caixa, "max-h-64 min-w-48 overflow-y-auto")}>
                            <ContextMenu.Item className={opcao} disabled={!f.parent_id} onClick={() => rodar(moverPasta, { id: f.id, destino: "", pasta: p.atual ?? "" })}><IconHome />Raiz</ContextMenu.Item>
                            {destinos.length > 0 && <ContextMenu.Separator className="-mx-1 my-1 h-px bg-border" />}
                            {destinos.map(({ f: d, nivel }) => {
                              const passa = altura + nivel > MAX_NIVEIS_PASTA;
                              return (
                                <ContextMenu.Item key={d.id} className={opcao} disabled={passa} title={passa ? LIMITE_NIVEIS : undefined} onClick={() => rodar(moverPasta, { id: f.id, destino: d.id, pasta: p.atual ?? "" })}>
                                  <Folder style={{ marginLeft: (nivel - 1) * 12 }} /><span className="truncate">{d.name}</span>
                                </ContextMenu.Item>
                              );
                            })}
                          </ContextMenu.Popup>
                        </ContextMenu.Positioner>
                      </ContextMenu.Portal>
                    </ContextMenu.SubmenuRoot>
                    <ContextMenu.Separator className="-mx-1 my-1 h-px bg-border" />
                    <ContextMenu.Item className={cn(opcao, "text-red-600 data-[highlighted]:text-red-600")} onClick={() => setApagar(f)}><IconTrash />Excluir pasta</ContextMenu.Item>
                  </ContextMenu.Popup>
                </ContextMenu.Positioner>
              </ContextMenu.Portal>
            </ContextMenu.Root>
          ) : linha}
          {(() => { const kids = tree(f.id, depth + 1); return Array.isArray(kids) && kids.length ? <ul>{kids}</ul> : null; })()}
          {editando?.tipo === "sub" && editando.id === f.id && (
            <div className="flex items-center gap-1 px-2 py-1.5" style={{ marginLeft: (depth + 1) * 14 }}>
              <Folder className="size-4 shrink-0 text-muted-foreground" />
              <input autoFocus value={campo} onChange={(e) => setCampo(e.target.value)} onKeyDown={teclas(f)} maxLength={80} placeholder="Nome da pasta" aria-label="Nome da pasta" className={cn(input, "h-6 min-w-0 flex-1 px-1 py-0")} />
              <Button type="button" size="icon" variant="ghost" className={botaoMini} aria-label="Criar pasta" disabled={!campo.trim()} onClick={() => concluirEdicao(f)}><IconCheck /></Button>
              <Button type="button" size="icon" variant="ghost" className={botaoMini} aria-label="Cancelar criação da pasta" onClick={fecharEdicao}><IconX /></Button>
            </div>
          )}
        </li>
      );
    });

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
              {p.podeEditar && <Button type="button" variant="ghost" size="icon-sm" title="Nova pasta na raiz" aria-label="Nova pasta na raiz" onClick={() => setNova((v) => !v)}><IconFolderUp /></Button>}
            </div>
            <div className="flex-1 space-y-3 px-3">
              <nav aria-label="Pastas">
                <ul className="space-y-0.5">
                  <li><Link href={href({ pasta: null, pagina: null })} aria-current={!p.atual && !p.sem ? "page" : undefined} className={navItem(!p.atual && !p.sem)} {...soltavel(null)}><Images className="size-4" /> Todas as mídias</Link></li>
                  <li><Link href={href({ pasta: "sem", pagina: null })} aria-current={p.sem ? "page" : undefined} className={navItem(p.sem)} {...soltavel(null)}><Folder className="size-4" /> Sem pasta</Link></li>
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
                  <input name="nome" autoFocus placeholder="Nova pasta" maxLength={80} required aria-label="Nome da nova pasta" className={`${input} min-w-0 flex-1`} />
                  <Button type="submit" size="sm" variant="outline">Criar</Button>
                </form>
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
              {p.podeEditar && <Uploader pasta={p.atual} pastas={opcoes} compact />}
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
            {/* "Somente Whites" da referência: só o visual, sem filtro (o Button desligado ignora o mouse; pointer-events-auto mostra a dica) */}
            <Button type="button" variant="outline" disabled title={INDISPONIVEL} className="h-8 shrink-0 gap-1.5 px-2.5 disabled:pointer-events-auto disabled:cursor-not-allowed"><IconStarFilled className="size-3.5" /><span className="hidden sm:inline">Somente Whites</span><SeloIndisponivel /></Button>
            <div className="flex overflow-hidden rounded-lg border border-white/8" role="group" aria-label="Modo de exibição">
              {([["grade", "Grade", LayoutGrid], ["lista", "Lista", List]] as const).map(([id, label, Icon]) => (
                <Button key={id} type="button" size="icon-sm" className="h-8 w-9 rounded-none" title={label} aria-label={label} variant={modo === id ? "default" : "ghost"} aria-pressed={modo === id} onClick={() => setModo(id)}><Icon /></Button>
              ))}
            </div>
          </form>

          {/* como na referência, com arquivos marcados a linha dos contadores vira a barra de seleção; vai de borda a borda (-mx-4) e mb-4 dá os 16px até o conteúdo (o space-y põe a margem embaixo) */}
          {p.podeEditar && sel.length > 0 ? (
            <div className="-mx-4 mb-4 flex flex-wrap items-center gap-2 border-y border-border bg-primary/5 px-3 py-2">
              <span className="whitespace-nowrap text-sm font-medium text-primary">{sel.length} {sel.length === 1 ? "arquivo selecionado" : "arquivos selecionados"}</span>
              <div className="hidden h-4 w-px bg-border sm:block" />
              {sel.length < ordem.length
                ? <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-xs sm:text-sm" title={`Selecionar todos (${ordem.length})`} onClick={() => setSel(ordem)}><IconCheck className="size-3.5" />Selecionar todos ({ordem.length})</Button>
                : <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-xs sm:text-sm" title="Desmarcar todos" onClick={() => setSel([])}><IconSquare className="size-3.5" />Desmarcar todos</Button>}
              <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-sm" title="Limpar seleção" onClick={() => setSel([])}><IconX className="size-3.5" />Limpar seleção</Button>
              <div className="hidden flex-1 sm:block" />
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {sel.length === 1 && (() => { const m = p.itens.find((x) => x.id === sel[0]); return m && (
                  <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-sm" title="Renomear criativo" aria-label={`Renomear ${m.name}`} onClick={() => abrirRen(m)}><IconPencil className="size-3.5" />Renomear</Button>
                ); })()}
                <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-sm" title="Mover para pasta" onClick={() => { rodar(moverMidia, { id: sel, destino: destLote, pasta: p.atual ?? "" }); setSel([]); setDestLote(""); }}><IconFolder className="size-3.5" />Mover para pasta</Button>
                <Select value={destLote} onChange={(e) => setDestLote(e.target.value)} aria-label="Pasta de destino" className={`${selectClass} h-8 w-[140px] sm:w-[220px]`}>
                  <option value="">Sem pasta</option>
                  {opcoes.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </Select>
                <Button type="button" size="sm" className="h-8 gap-1.5 border-0 text-sm" title="Criar campanha com mídias" aria-label="Criar campanha" disabled={!prontos.length} onClick={() => abrirAssistente(prontos)}><IconRocket className="size-3.5" />Criar campanha</Button>
                <Button type="button" variant="outline" size="sm" disabled title={INDISPONIVEL} aria-label={`Marcar ${sel.length} como White`} className="h-8 gap-1.5 text-sm disabled:pointer-events-auto disabled:cursor-not-allowed"><IconStar className="size-3.5" /><span className="hidden sm:inline">Marcar {sel.length} como White</span></Button>
                <ConfirmButton form="lote" formAction={excluirMidia} className="h-8 gap-1.5 border-0 bg-destructive/60 text-sm text-white hover:bg-destructive/90 dark:bg-destructive/60 dark:hover:bg-destructive/90" title={`Excluir ${plural(sel.length, "arquivo", "arquivos")}`} mensagem="Excluir os arquivos selecionados? Isso também remove o arquivo do armazenamento e não pode ser desfeito."><IconTrash className="size-3.5" />Excluir {plural(sel.length, "arquivo", "arquivos")}</ConfirmButton>
              </div>
            </div>
          ) : (
            <div className="-mx-4 mb-4 flex flex-wrap items-center justify-between gap-2 border-y border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-3 sm:gap-4">
                <span>{plural(p.totais.arquivos, "arquivo", "arquivos")}</span>
                <span className="flex items-center gap-1"><IconPhoto className="size-3" />{plural(p.totais.imagens, "Imagem", "Imagens")}</span>
                <span className="flex items-center gap-1"><IconVideo className="size-3" />{plural(p.totais.videos, "Vídeo", "Vídeos")}</span>
              </div>
              {p.podeEditar && <span className="hidden sm:inline">Clique no checkbox para selecionar · <kbd className="rounded border bg-muted px-1 py-0.5 text-[10px]">Shift</kbd>+clique para selecionar em massa</span>}
            </div>
          )}

          <div className="mb-4 flex h-[42px] items-center gap-2 rounded-lg sm:gap-3 border border-blue-800 bg-blue-900/20 px-3">
            <IconInfoCircle className="size-4 shrink-0 text-blue-400" />
            <p className="text-xs"><span className="font-medium text-blue-200">Limites de envio:</span><span className="ml-1 text-blue-300">Imagens até {LIMITS.image / MB}MB, vídeos até {LIMITS.video / MB / 1024}GB.</span></p>
          </div>

          {pager}

          <form id="lote" action={moverMidia} className="space-y-3">
            <input type="hidden" name="pasta" value={p.atual ?? ""} />
            {sel.map((id) => <input key={id} type="hidden" name="id" value={id} />)}
            {!p.itens.length ? (
              <EmptyState icon={Images} title={p.q || p.tipo ? "Nada encontrado" : "Nenhum arquivo aqui"} text={p.q || p.tipo ? "Tente outra busca ou tipo." : "Use “Upload” ou “Google Drive” para adicionar arquivos."} />
            ) : modo === "grade" ? (
              // cartão da referência (o mesmo do passo 1 do assistente); a estrela White é só visual
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(150px,100%),1fr))] gap-2 sm:gap-3">
                {p.itens.map((m, i) => (
                  <CartaoMidia
                    key={m.id} {...arrastavel(m.id)} m={opts[i]} url={urlDe(m.id)} on={sel.includes(m.id)} marcar={p.podeEditar ? (shift) => toggle(m.id, shift) : undefined}
                    onVer={() => (opts[i].thumb ? setTela(vistas.indexOf(opts[i])) : setDet(opts[i]))} onDetalhes={() => setDet(opts[i])}
                    extra={m.status !== "ready" && <span className={cn("absolute bottom-1 right-1 z-[2] rounded px-1.5 text-xs", m.status === "error" ? "bg-destructive text-white" : "bg-background")} title={m.error ?? undefined}>{aviso(m)}</span>}
                    rodape={p.podeEditar && (
                      <>
                        <Button type="button" size="icon" disabled className="size-8 rounded-[8px] border-0 bg-[#ea5153] text-white hover:bg-[#ea5153]/80 disabled:pointer-events-auto disabled:cursor-not-allowed" title={INDISPONIVEL} aria-label="Marcar como imagem White"><IconStar className="size-4" /></Button>
                        <Button type="button" size="icon" variant="ghost" className="size-7 text-muted-foreground hover:text-foreground" title="Renomear criativo" aria-label={`Renomear ${m.name}`} onClick={() => abrirRen(m)}><IconPencil className="size-4" /></Button>
                        <ConfirmButton icon form={`del-${m.id}`} title="Excluir" className="size-7 text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/20" mensagem={`Excluir "${m.name}"? Isso também remove o arquivo do armazenamento e não pode ser desfeito.`}><IconTrash className="size-4" /></ConfirmButton>
                      </>
                    )}
                  />
                ))}
              </ul>
            ) : (
              // lista da referência: um cartão com divisórias; clicar na linha marca (Shift = em massa), a miniatura e o olho abrem os detalhes
              <div className="flex flex-col gap-6 rounded-xl border border-border bg-card py-6 shadow-sm">
                <ul className="divide-y divide-border">
                  {p.itens.map((m, i) => {
                    const on = sel.includes(m.id);
                    const Tipo = m.kind === "video" ? IconVideo : IconPhoto;
                    const pare = (e: React.SyntheticEvent) => e.stopPropagation();
                    return (
                      <li key={m.id} {...arrastavel(m.id)} onClick={p.podeEditar ? (e) => toggle(m.id, e.shiftKey) : undefined} className={cn("group flex items-center gap-2 p-2 transition-colors hover:bg-muted/50 sm:gap-4 sm:p-4", p.podeEditar && "cursor-pointer", on && "bg-primary/5")}>
                        {p.podeEditar && (
                          <>
                            <input type="checkbox" checked={on} onChange={() => {}} onClick={(e) => { pare(e); toggle(m.id, e.shiftKey); }} aria-label={`Selecionar ${m.name}`} className="peer sr-only" />
                            <span aria-hidden className={caixaSel(on, cn("size-5 peer-focus-visible:outline peer-focus-visible:[--tw-outline-style:auto]", !on && "border-muted-foreground/30 hover:border-primary/50"))}>{on && <IconCheck className="size-3.5 text-white" />}</span>
                          </>
                        )}
                        <div onClick={(e) => { pare(e); setDet(opts[i]); }} className="relative size-10 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-muted sm:size-14">
                          <Thumb m={m} thumb={opts[i].thumb ?? undefined} className="size-full" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium sm:text-base" title={m.name}>{m.name}</p>
                          {m.status === "ready" ? (
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground sm:mt-1 sm:gap-x-3">
                              <span className="flex items-center gap-1"><Tipo className="size-3" />{tipoLabel(m)}</span>
                              {m.width && m.height ? <span className="hidden sm:inline">{m.width} × {m.height}</span> : null}
                              {m.duration_sec != null ? <span>{fmtDur(m.duration_sec)}</span> : null}
                              {m.size_bytes ? <span>{mb(m.size_bytes)}</span> : null}
                            </div>
                          ) : (
                            <p className={cn("mt-0.5 truncate text-xs sm:mt-1", m.status === "error" ? "text-destructive" : "text-muted-foreground")} title={m.error ?? undefined}>{aviso(m)}{m.error ? `: ${m.error}` : ""}</p>
                          )}
                        </div>
                        {p.podeEditar && (
                          // estrela White da referência: só o visual; o span segura o clique para não marcar a linha
                          <span onClick={pare} className="contents">
                            <button type="button" disabled aria-label="Marcar como imagem White" title={INDISPONIVEL} className="flex shrink-0 cursor-not-allowed items-center gap-1 rounded px-1.5 py-1 text-xs text-muted-foreground/50"><IconStar className="size-3.5" /></button>
                          </span>
                        )}
                        {p.envio[m.id] && <div className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground md:flex"><IconCalendar className="size-3" />{fmtCurto.format(new Date(p.envio[m.id]))}</div>}
                        <div onClick={pare} className="flex shrink-0 items-center gap-1">
                          <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Visualizar" aria-label={`Visualizar ${m.name}`} onClick={() => setDet(opts[i])}><IconEye className="size-4" /></Button>
                          {p.podeEditar && <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Renomear" aria-label={`Renomear ${m.name}`} onClick={() => abrirRen(m)}><IconPencil className="size-4" /></Button>}
                          {p.podeEditar && <ConfirmButton icon form={`del-${m.id}`} title="Excluir" mensagem={`Excluir "${m.name}"? Isso também remove o arquivo do armazenamento e não pode ser desfeito.`}><IconTrash className="size-4" /></ConfirmButton>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </form>
          {/* um formulário por linha, fora do lote, para excluir só aquele arquivo */}
          {p.podeEditar && p.itens.map((m) => (
            <form key={m.id} id={`del-${m.id}`} action={excluirMidia}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="pasta" value={p.atual ?? ""} /></form>
          ))}
          {pager}
        </div>
      </div>
      <Modal open={!!ren} onClose={() => setRen(null)} title="Renomear arquivo" className="max-w-md" finishLabel="Salvar" busy={renBusy} error={renErro} finishDisabled={!nome.trim()} onFinish={salvarNome}>
        <input data-autofocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} aria-label="Novo nome do arquivo" className={`${input} h-9 w-full`} />
      </Modal>
      <Modal
        bare open={!!apagar} onClose={() => setApagar(null)} className="max-w-lg" title={`Excluir a pasta ${apagar?.name ?? ""}?`} finishLabel="Excluir pasta"
        onFinish={() => { if (apagar) rodar(excluirPasta, { id: apagar.id, pasta: (p.atual && fora(apagar.id).has(p.atual) ? apagar.parent_id : p.atual) ?? "" }); setApagar(null); }}
      >
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">Se ela tiver subpastas, elas também serão excluídas. As mídias dela não são excluídas: voltam para &quot;Sem pasta&quot;.</p>
      </Modal>
      <Visualizador items={vistas} index={tela} onIndex={setTela} onClose={() => setTela(null)} />
      <DetalhesMidia m={det} video={det?.kind === "video" ? urlDe(det.id) : null} enviadoEm={det ? p.envio[det.id] ?? null : null} uso={det ? p.uso[det.id] ?? 0 : null} onClose={() => setDet(null)} />
    </div>
  );
}

function Thumb({ m, thumb, className }: { m: Media; thumb?: string; className: string }) {
  return (
    <span className={`flex items-center justify-center overflow-hidden bg-muted ${className}`}>
      {thumb
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={thumb} alt={m.name} loading="lazy" draggable={false} className="size-full object-cover" />
        : <FileVideo className="size-6 text-muted-foreground" aria-label={tipoLabel(m)} />}
    </span>
  );
}
