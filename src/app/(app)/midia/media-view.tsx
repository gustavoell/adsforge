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
import { folderHeight, LIMITS, MAX_FOLDER_DEPTH, MB, folderDepth } from "@/lib/media-rules";
import { PAGE_SIZES } from "@/lib/table";
import { rangeSelect } from "@/lib/selection";
import { createFolder, deleteMedia, deleteFolder, folderMediaIds, moveMedia, moveFolder, renameMedia, renameFolder } from "./actions";
import { VideoThumbnailDialog, type ThumbnailVideo } from "./video-thumbnail";
import { ConfirmButton } from "./confirm-button";
import { checkbox as caixaSel, MediaCard, mb } from "./media-card";
import { MediaDetails } from "./media-details";
import { Viewer } from "../criar-campanha/steps/viewer";
import type { MediaOpt } from "../criar-campanha/types";
import { Uploader } from "./uploader";
import { Select } from "@/components/app/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { IconCalendar, IconCheck, IconEye, IconFolder, IconHome, IconInfoCircle, IconPhoto, IconTrash, IconX } from "@/components/icons/tabler";
import { IconEdit, IconFolderPlus, IconFolderSymlink, IconFolderUp, IconPencil, IconRocket, IconSquare, IconVideo } from "@/components/icons/tabler-media";

export type MediaViewProps = {
  folders: MediaFolder[]; current: string | null; unfiled: boolean; withSubfolders: boolean; items: Media[];
  thumbs: Record<string, string>; // signed URL by storage_path (ready images and videos)
  thumbnailNames: Record<string, string>; // thumbnail image name by video id
  uploadedAt: Record<string, string>; usage: Record<string, number>; // "Enviado em" and "Uso" by media id
  totals: { files: number; images: number; videos: number }; q: string; kind: "" | "image" | "video";
  page: number; pageCount: number; perPage: number; total: number; canEdit: boolean; error?: string;
};

const input = "h-8 rounded-lg border border-foreground/8 bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fmtDur = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);
const kindLabel = (m: Media) => (m.kind === "video" ? "Vídeo" : "Imagem");
// "29/11/2026, 15:31:49", as in the reference
const fmtShort = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" });
const statusNote = (m: Media) => (m.status === "error" ? "Erro" : "Enviando…");
const pgBtn = "inline-flex h-8 w-[100px] items-center justify-center rounded-lg border border-border bg-secondary text-sm hover:bg-muted";
// folder context menu: same box and option styles as the Queue menus
const menuBox = "origin-[var(--transform-origin)] rounded-[8px] border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none transition-[opacity,scale] duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0";
const menuItem = "flex cursor-pointer select-none items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 [&_svg]:size-4";
const DRAG_TYPE = "application/x-adsforge-midia"; // ids of the media dragged onto a folder
const WIZARD_KEY = "adsforge:criar-campanha"; // wizard form saved in the browser
const DEPTH_LIMIT_MESSAGE = `Limite de ${MAX_FOLDER_DEPTH} níveis de pasta atingido`;
const navItem = (active: boolean) => `flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`;

export function MediaView(p: MediaViewProps) {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<"grade" | "lista">("lista");
  const [q, setQ] = useState(p.q);
  const [sel, setSel] = useState<string[]>([]);
  const [panelOpen, setPanelOpen] = useState(true);
  const [creatingRoot, setCreatingRoot] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null); // fullscreen viewer (index into the page's images)
  const [details, setDetails] = useState<MediaOpt | null>(null); // Visualizar / Editar detalhes dialog
  const [renaming, setRenaming] = useState<Media | null>(null);
  const [name, setName] = useState("");
  const [renBusy, setRenBusy] = useState(false);
  const [renError, setRenError] = useState<string | null>(null);
  const [thumbnailVideo, setThumbnailVideo] = useState<ThumbnailVideo | null>(null);
  const [editing, setEditing] = useState<{ kind: "sub" | "ren"; id: string } | null>(null); // new subfolder / rename, inline in the tree
  const [fieldValue, setFieldValue] = useState("");
  const [toDelete, setToDelete] = useState<MediaFolder | null>(null);
  const [batchDestination, setBatchDestination] = useState(""); // destination of "Mover para pasta" in the selection bar
  const [, startTransition] = useTransition();
  // calls a form action (which redirects back) without a <form> on the screen
  const runForm = (action: (fd: FormData) => Promise<void>, data: Record<string, string | string[]>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(data)) for (const x of [v].flat()) fd.append(k, x);
    startTransition(() => action(fd));
  };
  // the wizard restores the saved form and opens on the Criativos step: it starts with these files already chosen
  const openWizard = (ids: string[]) => {
    let s: { cfg?: Record<string, unknown> } | null = null;
    try { s = JSON.parse(localStorage.getItem(WIZARD_KEY) ?? "null"); } catch { /* invalid saved state: start from scratch */ }
    localStorage.setItem(WIZARD_KEY, JSON.stringify({ ...s, cfg: { ...s?.cfg, creatives: ids } }));
    router.push("/criar-campanha");
  };
  const saveName = async () => {
    if (!renaming) return;
    setRenBusy(true); setRenError(null);
    const r = await renameMedia(renaming.id, name);
    setRenBusy(false);
    if (r.ok) { setRenaming(null); toast.success("Mídia renomeada"); router.refresh(); } else setRenError(r.error);
  };
  const openRename = (m: Media) => { setName(m.name); setRenError(null); setRenaming(m); };
  const openThumbnail = (m: Media) => setThumbnailVideo({ id: m.id, name: m.name, thumbnail: m.thumbnail_media_id });
  // the same shape as wizard step 1, for the card, the details dialog and the viewer
  const opts: MediaOpt[] = p.items.map((m) => ({ id: m.id, name: m.name, kind: m.kind, thumb: m.kind === "image" ? p.thumbs[m.storage_path] ?? null : null, ready: m.status === "ready", width: m.width, height: m.height, sizeBytes: m.size_bytes, mimeType: m.mime_type }));
  const viewable = opts.filter((o) => o.thumb);
  const urlOf = (mid: string) => { const m = p.items.find((x) => x.id === mid); return m ? p.thumbs[m.storage_path] ?? null : null; };
  const anchor = useRef<string | null>(null);
  const byId = new Map(p.folders.map((f) => [f.id, f]));
  const pathOf = (fid: string) => { const o: string[] = []; for (let c = byId.get(fid); c && o.length < 50; c = c.parent_id ? byId.get(c.parent_id) : undefined) o.unshift(c.name); return o.join(" / "); };
  const folderOptions = p.folders.map((f) => ({ id: f.id, label: pathOf(f.id) })).sort((a, b) => a.label.localeCompare(b.label));
  const currentFolder = p.current ? byId.get(p.current) : undefined;
  // the folder and its subfolders (they cannot be the destination of the folder itself)
  const excludedTargets = (fid: string) => { const s = new Set([fid]); for (let grew = true; grew; ) { grew = false; for (const f of p.folders) if (f.parent_id && s.has(f.parent_id) && !s.has(f.id)) { s.add(f.id); grew = true; } } return s; };
  const hasNested = p.folders.some((f) => f.parent_id);

  const href = (extra: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const base: Record<string, string | number | null> = { pasta: p.unfiled ? "sem" : p.current, sub: p.withSubfolders ? 1 : null, q: p.q || null, tipo: p.kind || null, por: p.perPage === PAGE_SIZES[0] ? null : p.perPage, ...extra };
    for (const [k, v] of Object.entries(base)) if (v) u.set(k, String(v));
    return `/midia${u.size ? `?${u}` : ""}`;
  };
  const order = p.items.map((m) => m.id);
  const toggle = (id: string, shift: boolean) => { setSel((s) => rangeSelect(order, s, anchor.current, id, shift)); anchor.current = id; };
  // dragging a file (or the selection, if it is in it) onto a folder in the panel moves it there
  const draggableProps = (id: string) => p.canEdit ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(sel.includes(id) ? sel : [id])); e.dataTransfer.effectAllowed = "move"; },
  } : {};
  // as in the reference, dropping media does not light up an outline; the selection is cleared after moving
  const dropTargetProps = (destination: string | null) => p.canEdit ? {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => {
      const ids = e.dataTransfer.getData(DRAG_TYPE);
      if (!ids) return;
      e.preventDefault();
      runForm(moveMedia, { id: JSON.parse(ids) as string[], destino: destination ?? "", pasta: p.current ?? "" });
      setSel([]);
    },
  } : {};
  const readyIds = p.items.filter((m) => sel.includes(m.id) && m.status === "ready").map((m) => m.id);
  const closeEditing = () => { setEditing(null); setFieldValue(""); };
  const commitEditing = (f: MediaFolder) => {
    const name = fieldValue.trim();
    if (editing?.kind === "sub" && name) runForm(createFolder, { nome: name, pai: f.id, pasta: p.current ?? "" });
    if (editing?.kind === "ren" && name && name !== f.name) runForm(renameFolder, { id: f.id, nome: name, pasta: p.current ?? "" });
    closeEditing();
  };
  const editKeys = (f: MediaFolder) => (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); commitEditing(f); } if (e.key === "Escape") closeEditing(); };
  // folders in tree order, with the level (root = 1) for the indentation of the "Mover para" submenu
  const inOrder = (parent: string | null = null, level = 1): { f: MediaFolder; level: number }[] =>
    p.folders.filter((f) => (f.parent_id ?? null) === parent).flatMap((f) => [{ f, level }, ...inOrder(f.id, level + 1)]);
  const createCampaignFromFolder = async (f: MediaFolder) => {
    const { ids, total } = await folderMediaIds(f.id, p.withSubfolders);
    if (!ids.length) return void toast.error("Nenhuma mídia pronta nesta pasta");
    if (total > ids.length) toast.warning(`A campanha começou com ${ids.length} de ${total} mídias prontas da pasta. Escolha o restante na etapa de criativos.`);
    openWizard(ids);
  };
  const miniButton = "size-5 shrink-0 border-0 [&_svg]:size-3";
  const editingInTree = useRef(false); // the menu does not return focus when it opens a field in the tree

  const tree = (parent: string | null, depth = 0): React.ReactNode =>
    p.folders.filter((f) => (f.parent_id ?? null) === parent).map((f) => {
      const full = folderDepth(p.folders, f.id) >= MAX_FOLDER_DEPTH;
      const isRenaming = editing?.kind === "ren" && editing.id === f.id;
      const openSubfolder = () => { if (!full) { setFieldValue(""); setEditing({ kind: "sub", id: f.id }); } };
      const folderIcon = p.current === f.id ? <FolderOpen className="size-4 shrink-0" /> : <Folder className="size-4 shrink-0" />;
      // the row is the drop area; the link navigates and the hover (or focus) buttons sit next to it
      const row = (
        <div style={{ marginLeft: depth * 14 }} className={cn("group", navItem(p.current === f.id))} {...dropTargetProps(f.id)}>
          {isRenaming ? (
            <span className="flex min-w-0 flex-1 items-center gap-1">
              {folderIcon}
              <input autoFocus value={fieldValue} onChange={(e) => setFieldValue(e.target.value)} onKeyDown={editKeys(f)} maxLength={80} aria-label="Nome da pasta" className={cn(input, "h-6 min-w-0 flex-1 px-1 py-0 text-foreground")} />
              <Button type="button" size="icon" variant="ghost" className={miniButton} aria-label="Confirmar" onClick={() => commitEditing(f)}><IconCheck /></Button>
              <Button type="button" size="icon" variant="ghost" className={miniButton} aria-label="Cancelar" onClick={closeEditing}><IconX /></Button>
            </span>
          ) : (
            <Link href={href({ pasta: f.id, pagina: null })} aria-current={p.current === f.id ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {folderIcon}<span className="truncate">{f.name}</span>
            </Link>
          )}
          {p.canEdit && !isRenaming && (
            <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              <Button type="button" size="icon" variant="ghost" className={miniButton} disabled={full} title={full ? DEPTH_LIMIT_MESSAGE : `Nova subpasta em ${f.name}`} aria-label={`Nova subpasta em ${f.name}`} onClick={openSubfolder}><IconFolderPlus /></Button>
              <Button type="button" size="icon" variant="ghost" className={cn(miniButton, "text-destructive hover:text-destructive")} title={`Excluir pasta ${f.name}`} aria-label={`Excluir pasta ${f.name}`} onClick={() => setToDelete(f)}><IconTrash /></Button>
            </span>
          )}
        </div>
      );
      const destinations = inOrder().filter((d) => !excludedTargets(f.id).has(d.f.id) && d.f.id !== f.parent_id);
      const height = folderHeight(p.folders, f.id);
      return (
        <li key={f.id}>
          {/* right-click on the folder: the reference's menu */}
          {p.canEdit ? (
            <ContextMenu.Root>
              <ContextMenu.Trigger>{row}</ContextMenu.Trigger>
              <ContextMenu.Portal>
                <ContextMenu.Positioner className="z-50 outline-none">
                  <ContextMenu.Popup className={cn(menuBox, "w-56")} finalFocus={() => { const returnFocus = !editingInTree.current; editingInTree.current = false; return returnFocus; }}>
                    <ContextMenu.Item className={menuItem} onClick={() => void createCampaignFromFolder(f)}><IconRocket />Criar campanha com mídias</ContextMenu.Item>
                    <ContextMenu.Separator className="-mx-1 my-1 h-px bg-border" />
                    <ContextMenu.Item className={menuItem} disabled={full} title={full ? DEPTH_LIMIT_MESSAGE : undefined} onClick={() => { editingInTree.current = true; openSubfolder(); }}><IconFolderPlus />Nova subpasta</ContextMenu.Item>
                    <ContextMenu.Item className={menuItem} onClick={() => { editingInTree.current = true; setFieldValue(f.name); setEditing({ kind: "ren", id: f.id }); }}><IconEdit />Renomear</ContextMenu.Item>
                    <ContextMenu.SubmenuRoot>
                      <ContextMenu.SubmenuTrigger className={menuItem}><IconFolderSymlink />Mover para<ChevronRight className="ml-auto" /></ContextMenu.SubmenuTrigger>
                      <ContextMenu.Portal>
                        <ContextMenu.Positioner className="z-50 outline-none">
                          <ContextMenu.Popup className={cn(menuBox, "max-h-64 min-w-48 overflow-y-auto")}>
                            <ContextMenu.Item className={menuItem} disabled={!f.parent_id} onClick={() => runForm(moveFolder, { id: f.id, destino: "", pasta: p.current ?? "" })}><IconHome />Raiz</ContextMenu.Item>
                            {destinations.length > 0 && <ContextMenu.Separator className="-mx-1 my-1 h-px bg-border" />}
                            {destinations.map(({ f: d, level }) => {
                              const tooDeep = height + level > MAX_FOLDER_DEPTH;
                              return (
                                <ContextMenu.Item key={d.id} className={menuItem} disabled={tooDeep} title={tooDeep ? DEPTH_LIMIT_MESSAGE : undefined} onClick={() => runForm(moveFolder, { id: f.id, destino: d.id, pasta: p.current ?? "" })}>
                                  <Folder style={{ marginLeft: (level - 1) * 12 }} /><span className="truncate">{d.name}</span>
                                </ContextMenu.Item>
                              );
                            })}
                          </ContextMenu.Popup>
                        </ContextMenu.Positioner>
                      </ContextMenu.Portal>
                    </ContextMenu.SubmenuRoot>
                    <ContextMenu.Separator className="-mx-1 my-1 h-px bg-border" />
                    <ContextMenu.Item className={cn(menuItem, "text-destructive data-[highlighted]:text-destructive")} onClick={() => setToDelete(f)}><IconTrash />Excluir pasta</ContextMenu.Item>
                  </ContextMenu.Popup>
                </ContextMenu.Positioner>
              </ContextMenu.Portal>
            </ContextMenu.Root>
          ) : row}
          {(() => { const kids = tree(f.id, depth + 1); return Array.isArray(kids) && kids.length ? <ul>{kids}</ul> : null; })()}
          {editing?.kind === "sub" && editing.id === f.id && (
            <div className="flex items-center gap-1 px-2 py-1.5" style={{ marginLeft: (depth + 1) * 14 }}>
              <Folder className="size-4 shrink-0 text-muted-foreground" />
              <input autoFocus value={fieldValue} onChange={(e) => setFieldValue(e.target.value)} onKeyDown={editKeys(f)} maxLength={80} placeholder="Nome da pasta" aria-label="Nome da pasta" className={cn(input, "h-6 min-w-0 flex-1 px-1 py-0")} />
              <Button type="button" size="icon" variant="ghost" className={miniButton} aria-label="Criar pasta" disabled={!fieldValue.trim()} onClick={() => commitEditing(f)}><IconCheck /></Button>
              <Button type="button" size="icon" variant="ghost" className={miniButton} aria-label="Cancelar criação da pasta" onClick={closeEditing}><IconX /></Button>
            </div>
          )}
        </li>
      );
    });

  const from = p.total ? (p.page - 1) * p.perPage + 1 : 0;
  const to = Math.min(p.total, p.page * p.perPage);
  const pager = (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>Mostrando {from}-{to} de {p.total}</span>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2">Exibir:
          <Select aria-label="Itens por página" className={`${selectClass} h-8 w-20`} value={p.perPage} onChange={(e) => router.push(href({ por: Number(e.target.value), pagina: null }))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>
        <div className="flex items-center gap-3">
          {p.page > 1 ? <Link href={href({ pagina: p.page - 1 })} className={pgBtn}>Anterior</Link> : <span className={`${pgBtn} opacity-50`}>Anterior</span>}
          <span>{p.page} de {p.pageCount}</span>
          {p.page < p.pageCount ? <Link href={href({ pagina: p.page + 1 })} className={pgBtn}>Próxima</Link> : <span className={`${pgBtn} opacity-50`}>Próxima</span>}
        </div>
      </div>
    </div>
  );

  const pill = p.unfiled ? "Sem pasta" : currentFolder ? pathOf(currentFolder.id) : "Todas as mídias";

  return (
    <div className="space-y-3">
      {p.error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{p.error}</p>}
      <h1 className="sr-only">Biblioteca de mídia</h1>
      <div className={`grid min-h-[calc(100dvh-9rem)] overflow-hidden rounded-2xl border border-border bg-card ${panelOpen ? "lg:grid-cols-[260px_1fr]" : ""}`}>
        {panelOpen && (
          <aside className="flex min-w-0 flex-col border-b border-border lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between px-4 py-3">
              <h2 className="text-sm font-semibold">Pastas</h2>
              {p.canEdit && <Button type="button" variant="ghost" size="icon-sm" title="Nova pasta na raiz" aria-label="Nova pasta na raiz" onClick={() => setCreatingRoot((v) => !v)}><IconFolderUp /></Button>}
            </div>
            <div className="flex-1 space-y-3 px-3">
              <nav aria-label="Pastas">
                <ul className="space-y-0.5">
                  <li><Link href={href({ pasta: null, pagina: null })} aria-current={!p.current && !p.unfiled ? "page" : undefined} className={navItem(!p.current && !p.unfiled)} {...dropTargetProps(null)}><Images className="size-4" /> Todas as mídias</Link></li>
                  <li><Link href={href({ pasta: "sem", pagina: null })} aria-current={p.unfiled ? "page" : undefined} className={navItem(p.unfiled)} {...dropTargetProps(null)}><Folder className="size-4" /> Sem pasta</Link></li>
                  {tree(null)}
                </ul>
              </nav>
              {!p.folders.length && (
                <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
                  <Folder className="size-8" />
                  <p>Nenhuma pasta criada</p>
                  {p.canEdit && <button type="button" onClick={() => setCreatingRoot(true)} className="text-primary hover:underline">Criar primeira pasta</button>}
                </div>
              )}
              {p.canEdit && creatingRoot && (
                <form action={createFolder} className="flex gap-1">
                  <input type="hidden" name="pasta" value={p.current ?? ""} />
                  <input name="nome" autoFocus placeholder="Nova pasta" maxLength={80} required aria-label="Nome da nova pasta" className={`${input} min-w-0 flex-1`} />
                  <Button type="submit" size="sm" variant="outline">Criar</Button>
                </form>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
              {hasNested ? (
                <Link href={href({ sub: p.withSubfolders ? null : 1, pagina: null })} role="switch" aria-checked={p.withSubfolders} className="flex items-center gap-2">
                  <span className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${p.withSubfolders ? "bg-primary" : "bg-muted"}`}><span className={`size-3 rounded-full bg-white transition-transform ${p.withSubfolders ? "translate-x-3" : ""}`} /></span>
                  Incluir subpastas
                </Link>
              ) : <span />}
              <span className="flex items-center gap-1"><Folder className="size-3.5" /> {p.folders.length} {p.folders.length === 1 ? "pasta" : "pastas"}</span>
            </div>
          </aside>
        )}

        <div className="min-w-0 space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Recolher painel" aria-label="Recolher painel de pastas" aria-pressed={!panelOpen} onClick={() => setPanelOpen((v) => !v)}><PanelLeft /></Button>
              <span className="inline-flex h-8 min-w-[141px] items-center gap-2 rounded-lg bg-muted px-3 text-sm"><Images className="size-4 text-muted-foreground" />{pill}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Atualizar" aria-label="Atualizar" onClick={() => router.refresh()}><RefreshCw /></Button>
              {p.canEdit && <Uploader folder={p.current} folders={folderOptions} compact />}
            </div>
          </div>

          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); router.push(href({ q: q.trim().slice(0, 80) || null, pagina: null })); }}>
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar..." aria-label="Buscar por nome (em toda a biblioteca)" className={`${input} w-full pl-9`} />
            </div>
            <Select aria-label="Tipo" className={`${selectClass} h-8 w-[130px]`} value={p.kind} onChange={(e) => router.push(href({ tipo: e.target.value || null, pagina: null }))}>
              <option value="">Todos</option>
              <option value="image">Imagens</option>
              <option value="video">Vídeos</option>
            </Select>
            <div className="flex overflow-hidden rounded-lg border border-foreground/8" role="group" aria-label="Modo de exibição">
              {([["grade", "Grade", LayoutGrid], ["lista", "Lista", List]] as const).map(([id, label, Icon]) => (
                <Button key={id} type="button" size="icon-sm" className="h-8 w-9 rounded-none" title={label} aria-label={label} variant={viewMode === id ? "default" : "ghost"} aria-pressed={viewMode === id} onClick={() => setViewMode(id)}><Icon /></Button>
              ))}
            </div>
          </form>

          {/* as in the reference, with files selected the counters row becomes the selection bar; it spans edge to edge (-mx-4) and mb-4 gives the 16px down to the content (space-y puts the margin below) */}
          {p.canEdit && sel.length > 0 ? (
            <div className="-mx-4 mb-4 flex flex-wrap items-center gap-2 border-y border-border bg-primary/5 px-3 py-2">
              <span className="whitespace-nowrap text-sm font-medium text-primary">{sel.length} {sel.length === 1 ? "arquivo selecionado" : "arquivos selecionados"}</span>
              <div className="hidden h-4 w-px bg-border sm:block" />
              {sel.length < order.length
                ? <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-xs sm:text-sm" title={`Selecionar todos (${order.length})`} onClick={() => setSel(order)}><IconCheck className="size-3.5" />Selecionar todos ({order.length})</Button>
                : <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-xs sm:text-sm" title="Desmarcar todos" onClick={() => setSel([])}><IconSquare className="size-3.5" />Desmarcar todos</Button>}
              <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-sm" title="Limpar seleção" onClick={() => setSel([])}><IconX className="size-3.5" />Limpar seleção</Button>
              <div className="hidden flex-1 sm:block" />
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {sel.length === 1 && (() => { const m = p.items.find((x) => x.id === sel[0]); return m && (
                  <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-sm" title="Renomear criativo" aria-label={`Renomear ${m.name}`} onClick={() => openRename(m)}><IconPencil className="size-3.5" />Renomear</Button>
                ); })()}
                <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 text-sm" title="Mover para pasta" onClick={() => { runForm(moveMedia, { id: sel, destino: batchDestination, pasta: p.current ?? "" }); setSel([]); setBatchDestination(""); }}><IconFolder className="size-3.5" />Mover para pasta</Button>
                <Select value={batchDestination} onChange={(e) => setBatchDestination(e.target.value)} aria-label="Pasta de destino" className={`${selectClass} h-8 w-[140px] sm:w-[220px]`}>
                  <option value="">Sem pasta</option>
                  {folderOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </Select>
                <Button type="button" size="sm" className="h-8 gap-1.5 border-0 text-sm" title="Criar campanha com mídias" aria-label="Criar campanha" disabled={!readyIds.length} onClick={() => openWizard(readyIds)}><IconRocket className="size-3.5" />Criar campanha</Button>
                <ConfirmButton form="lote" formAction={deleteMedia} className="h-8 gap-1.5 border-0 bg-destructive/60 text-sm text-white hover:bg-destructive/90 dark:bg-destructive/60 dark:hover:bg-destructive/90" title={`Excluir ${plural(sel.length, "arquivo", "arquivos")}`} message="Excluir os arquivos selecionados? Isso também remove o arquivo do armazenamento e não pode ser desfeito."><IconTrash className="size-3.5" />Excluir {plural(sel.length, "arquivo", "arquivos")}</ConfirmButton>
              </div>
            </div>
          ) : (
            <div className="-mx-4 mb-4 flex flex-wrap items-center justify-between gap-2 border-y border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-3 sm:gap-4">
                <span>{plural(p.totals.files, "arquivo", "arquivos")}</span>
                <span className="flex items-center gap-1"><IconPhoto className="size-3" />{plural(p.totals.images, "Imagem", "Imagens")}</span>
                <span className="flex items-center gap-1"><IconVideo className="size-3" />{plural(p.totals.videos, "Vídeo", "Vídeos")}</span>
              </div>
              {p.canEdit && <span className="hidden sm:inline">Clique no checkbox para selecionar · <kbd className="rounded border bg-muted px-1 py-0.5 text-[10px]">Shift</kbd>+clique para selecionar em massa</span>}
            </div>
          )}

          <div className="mb-4 flex h-[42px] items-center gap-2 rounded-lg sm:gap-3 border border-blue-800 bg-blue-900/20 px-3">
            <IconInfoCircle className="size-4 shrink-0 text-blue-400" />
            <p className="text-xs"><span className="font-medium text-blue-200">Limites de envio:</span><span className="ml-1 text-blue-300">Imagens até {LIMITS.image / MB}MB, vídeos até {LIMITS.video / MB / 1024}GB.</span></p>
          </div>

          {pager}

          <form id="lote" action={moveMedia} className="space-y-3">
            <input type="hidden" name="pasta" value={p.current ?? ""} />
            {sel.map((id) => <input key={id} type="hidden" name="id" value={id} />)}
            {!p.items.length ? (
              <EmptyState icon={Images} title={p.q || p.kind ? "Nada encontrado" : "Nenhum arquivo aqui"} text={p.q || p.kind ? "Tente outra busca ou tipo." : "Use “Upload” ou “Google Drive” para adicionar arquivos."} />
            ) : viewMode === "grade" ? (
              // the reference's card (the same as wizard step 1)
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(150px,100%),1fr))] gap-2 sm:gap-3">
                {p.items.map((m, i) => (
                  <MediaCard
                    key={m.id} {...draggableProps(m.id)} m={opts[i]} url={urlOf(m.id)} on={sel.includes(m.id)} toggle={p.canEdit ? (shift) => toggle(m.id, shift) : undefined}
                    onView={() => (opts[i].thumb ? setViewerIndex(viewable.indexOf(opts[i])) : setDetails(opts[i]))} onDetails={() => setDetails(opts[i])}
                    extra={m.status !== "ready" && <span className={cn("absolute bottom-1 right-1 z-[2] rounded px-1.5 text-xs", m.status === "error" ? "bg-destructive text-white" : "bg-background")} title={m.error ?? undefined}>{statusNote(m)}</span>}
                    footer={p.canEdit && (
                      <>
                        <Button type="button" size="icon" variant="ghost" className="size-7 text-muted-foreground hover:text-foreground" title="Renomear criativo" aria-label={`Renomear ${m.name}`} onClick={() => openRename(m)}><IconPencil className="size-4" /></Button>
                        {m.kind === "video" && <Button type="button" size="icon" variant="ghost" className="size-7 text-muted-foreground hover:text-foreground" title={p.thumbnailNames[m.id] ? `Trocar capa (${p.thumbnailNames[m.id]})` : "Definir capa"} aria-label={`Definir capa de ${m.name}`} onClick={() => openThumbnail(m)}><IconPhoto className="size-4" /></Button>}
                        <ConfirmButton icon form={`del-${m.id}`} title="Excluir" className="size-7 text-destructive hover:bg-destructive hover:text-destructive dark:hover:bg-destructive/10" message={`Excluir "${m.name}"? Isso também remove o arquivo do armazenamento e não pode ser desfeito.`}><IconTrash className="size-4" /></ConfirmButton>
                      </>
                    )}
                  />
                ))}
              </ul>
            ) : (
              // the reference's list: one card with dividers; clicking the row selects (Shift = range), the thumbnail and the eye open the details
              <div className="flex flex-col gap-6 rounded-xl border border-border bg-card py-6">
                <ul className="divide-y divide-border">
                  {p.items.map((m, i) => {
                    const on = sel.includes(m.id);
                    const KindIcon = m.kind === "video" ? IconVideo : IconPhoto;
                    const stop = (e: React.SyntheticEvent) => e.stopPropagation();
                    return (
                      <li key={m.id} {...draggableProps(m.id)} onClick={p.canEdit ? (e) => toggle(m.id, e.shiftKey) : undefined} className={cn("group flex items-center gap-2 p-2 transition-colors hover:bg-muted/50 sm:gap-4 sm:p-4", p.canEdit && "cursor-pointer", on && "bg-primary/5")}>
                        {p.canEdit && (
                          <>
                            <input type="checkbox" checked={on} onChange={() => {}} onClick={(e) => { stop(e); toggle(m.id, e.shiftKey); }} aria-label={`Selecionar ${m.name}`} className="peer sr-only" />
                            <span aria-hidden className={caixaSel(on, cn("size-5 peer-focus-visible:outline peer-focus-visible:[--tw-outline-style:auto]", !on && "border-muted-foreground/30 hover:border-primary/50"))}>{on && <IconCheck className="size-3.5 text-white" />}</span>
                          </>
                        )}
                        <div onClick={(e) => { stop(e); setDetails(opts[i]); }} className="relative size-10 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-muted sm:size-14">
                          <Thumb m={m} thumb={opts[i].thumb ?? undefined} className="size-full" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium sm:text-base" title={m.name}>{m.name}</p>
                          {m.status === "ready" ? (
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground sm:mt-1 sm:gap-x-3">
                              <span className="flex items-center gap-1"><KindIcon className="size-3" />{kindLabel(m)}</span>
                              {m.width && m.height ? <span className="hidden sm:inline">{m.width} × {m.height}</span> : null}
                              {m.duration_sec != null ? <span>{fmtDur(m.duration_sec)}</span> : null}
                              {m.size_bytes ? <span>{mb(m.size_bytes)}</span> : null}
                              {p.thumbnailNames[m.id] ? <span className="max-w-48 truncate" title={`Capa: ${p.thumbnailNames[m.id]}`}>Capa: {p.thumbnailNames[m.id]}</span> : null}
                            </div>
                          ) : (
                            <p className={cn("mt-0.5 truncate text-xs sm:mt-1", m.status === "error" ? "text-destructive" : "text-muted-foreground")} title={m.error ?? undefined}>{statusNote(m)}{m.error ? `: ${m.error}` : ""}</p>
                          )}
                        </div>
                        {p.uploadedAt[m.id] && <div className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground md:flex"><IconCalendar className="size-3" />{fmtShort.format(new Date(p.uploadedAt[m.id]))}</div>}
                        <div onClick={stop} className="flex shrink-0 items-center gap-1">
                          <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Visualizar" aria-label={`Visualizar ${m.name}`} onClick={() => setDetails(opts[i])}><IconEye className="size-4" /></Button>
                          {p.canEdit && <Button type="button" variant="ghost" size="icon-sm" className="size-8" title="Renomear" aria-label={`Renomear ${m.name}`} onClick={() => openRename(m)}><IconPencil className="size-4" /></Button>}
                          {p.canEdit && m.kind === "video" && <Button type="button" variant="ghost" size="icon-sm" className="size-8" title={p.thumbnailNames[m.id] ? `Trocar capa (${p.thumbnailNames[m.id]})` : "Definir capa"} aria-label={`Definir capa de ${m.name}`} onClick={() => openThumbnail(m)}><IconPhoto className="size-4" /></Button>}
                          {p.canEdit && <ConfirmButton icon form={`del-${m.id}`} title="Excluir" message={`Excluir "${m.name}"? Isso também remove o arquivo do armazenamento e não pode ser desfeito.`}><IconTrash className="size-4" /></ConfirmButton>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </form>
          {/* one form per row, outside the batch, to delete only that file */}
          {p.canEdit && p.items.map((m) => (
            <form key={m.id} id={`del-${m.id}`} action={deleteMedia}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="pasta" value={p.current ?? ""} /></form>
          ))}
          {pager}
        </div>
      </div>
      <Modal open={!!renaming} onClose={() => setRenaming(null)} title="Renomear arquivo" className="max-w-md" finishLabel="Salvar" busy={renBusy} error={renError} finishDisabled={!name.trim()} onFinish={saveName}>
        <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} maxLength={200} aria-label="Novo nome do arquivo" className={`${input} h-9 w-full`} />
      </Modal>
      <Modal
        bare open={!!toDelete} onClose={() => setToDelete(null)} className="max-w-lg" title={`Excluir a pasta ${toDelete?.name ?? ""}?`} finishLabel="Excluir pasta"
        onFinish={() => { if (toDelete) runForm(deleteFolder, { id: toDelete.id, pasta: (p.current && excludedTargets(toDelete.id).has(p.current) ? toDelete.parent_id : p.current) ?? "" }); setToDelete(null); }}
      >
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">Se ela tiver subpastas, elas também serão excluídas. As mídias dela não são excluídas: voltam para &quot;Sem pasta&quot;.</p>
      </Modal>
      {thumbnailVideo && <VideoThumbnailDialog key={thumbnailVideo.id} video={thumbnailVideo} onClose={() => setThumbnailVideo(null)} onSaved={() => { setThumbnailVideo(null); router.refresh(); }} />}
      <Viewer items={viewable} index={viewerIndex} onIndex={setViewerIndex} onClose={() => setViewerIndex(null)} />
      <MediaDetails m={details} video={details?.kind === "video" ? urlOf(details.id) : null} uploadedAt={details ? p.uploadedAt[details.id] ?? null : null} usage={details ? p.usage[details.id] ?? 0 : null} onClose={() => setDetails(null)} />
    </div>
  );
}

function Thumb({ m, thumb, className }: { m: Media; thumb?: string; className: string }) {
  return (
    <span className={`flex items-center justify-center overflow-hidden bg-muted ${className}`}>
      {thumb
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={thumb} alt={m.name} loading="lazy" draggable={false} className="size-full object-cover" />
        : <FileVideo className="size-6 text-muted-foreground" aria-label={kindLabel(m)} />}
    </span>
  );
}
