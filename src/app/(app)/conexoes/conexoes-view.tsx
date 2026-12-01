"use client";
import { Boxes, Building2, Clock, FileText, Filter, GraduationCap, LayoutGrid, List, Loader2, MoreHorizontal, Pencil, Plus, RefreshCw, RotateCw, Search, Target, Trash2 } from "lucide-react";
import Link from "next/link";
import { OnboardingVideo } from "@/components/onboarding-video";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconUser } from "@/components/icons/tabler";
import { IconNetwork } from "@/components/icons/tabler-conexoes";
import { IconId } from "@/components/icons/tabler-perfis-bm";
import { cn } from "@/lib/utils";
import { conectarPerfil, sincronizar } from "./actions";
import { ConectarModal, type Preset } from "./conectar-modal";
import { AtualizarToken, EditarModal } from "./editar-modal";
import { textoErro } from "./erros";
import { ExcluirModal } from "./remover-button";
import { TutorialConexao } from "./tutorial-conexao";
import { Select } from "@/components/app/select";

export type ConexaoRow = {
  id: string; kind: "profile" | "system_user" | "app"; name: string; fbName: string | null; businessId: string | null; appId: string | null;
  permissions: string[]; status: "ok" | "expired" | "error"; lastError: string | null; lastSyncAt: string | null; createdAt: string | null; accounts: number; pages: number;
};

// Facebook App e login aparecem como "Perfil", como na referência
const TIPO = { profile: "Perfil", system_user: "Usuário do sistema", app: "Perfil" } as const;
const STATUS = {
  ok: { label: "Ativa", cls: "bg-emerald-500/15 text-emerald-400" },
  expired: { label: "Expirada", cls: "bg-amber-500/15 text-amber-400" },
  error: { label: "Erro", cls: "bg-destructive/15 text-destructive" },
} as const;
const VISTO = "conexoes-tutorial-visto";
// selo do cartão medido na referência: h-5, px-1.5, borda, 10px/500 e ícone de 12px
const selo = "h-5 items-center gap-1 border border-primary/20 bg-primary/10 px-1.5 py-0 text-[10px] text-primary [&>svg]:size-3";
// "01/12/2026 às 05:20", como a referência
const quando = (d: string | null) => (d ? `${new Date(d).toLocaleDateString("pt-BR")} às ${new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "nunca");
const iniciais = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
const subnome = (c: ConexaoRow) => (c.businessId ? `BM ${c.businessId}` : c.appId ? `App ${c.appId}` : TIPO[c.kind]);
// 2ª linha do perfil: o nome da conta do Facebook com o ícone de usuário, como na referência (sem ele, o tipo)
const Subnome = ({ c }: { c: ConexaoRow }) => (c.fbName ? <span className="inline-flex min-w-0 items-center gap-1"><IconUser className="size-3 shrink-0" /><span className="truncate">{c.fbName}</span></span> : <>{subnome(c)}</>);
const nApps = (c: ConexaoRow) => (c.appId ? 1 : 0);
const pixelsHref = (c: ConexaoRow) => `/pixels?perfil=${c.id}`;

function Badge({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", cls)}>{children}</span>;
}

function Avatar({ nome, size }: { nome: string; size: string }) {
  return <span className={`bg-brand flex ${size} shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white`}>{iniciais(nome) || <Building2 className="size-5" />}</span>;
}

const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-secondary [&_svg]:size-4 [&_svg]:text-muted-foreground";

// menu ⋯ "Ações do perfil" da Lista (mesmo padrão do menu das contas: portal, Esc e clique fora fecham)
function PerfilMenu({ c, busy, onEdit, onSync, onProxy, onDelete }: { c: ConexaoRow; busy: boolean; onEdit: () => void; onSync: () => void; onProxy: () => void; onDelete: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!pos) return;
    const t = requestAnimationFrame(() => setShown(true));
    const close = () => { setShown(false); setPos(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); btn.current?.focus(); } };
    const click = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-perfil-menu]") && !btn.current?.contains(e.target as Node)) close(); };
    document.addEventListener("keydown", key); document.addEventListener("mousedown", click);
    window.addEventListener("scroll", close, true); window.addEventListener("resize", close);
    return () => { cancelAnimationFrame(t); document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [pos]);
  const close = () => { setShown(false); setPos(null); };
  const run = (f: () => void) => () => { close(); f(); };
  return (
    <>
      <button
        ref={btn} type="button" aria-label="Ações do perfil" title="Ações do perfil" aria-haspopup="menu" aria-expanded={!!pos}
        onClick={() => { if (pos) return close(); const r = btn.current!.getBoundingClientRect(); setPos({ top: r.bottom + 4, right: window.innerWidth - r.right }); }}
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
      ><MoreHorizontal className="size-4" /></button>
      {pos && createPortal(
        <div data-perfil-menu role="menu" style={{ top: pos.top, right: pos.right }}
          className={`fixed z-50 w-48 rounded-xl border border-white/10 bg-card p-1 shadow-2xl transition duration-150 ${shown ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`}>
          <button role="menuitem" className={item} onClick={run(onEdit)}><Pencil /> Editar</button>
          <button role="menuitem" className={item} disabled={busy} onClick={run(onSync)}><RefreshCw /> Sincronizar</button>
          <Link role="menuitem" className={item} href={pixelsHref(c)} onClick={close}><Target /> Pixels</Link>
          <button role="menuitem" className={item} onClick={run(onProxy)}><IconNetwork /> Configurar proxy</button>
          <div role="separator" className="my-1 h-px bg-white/8" />
          <button role="menuitem" className={`${item} text-destructive hover:bg-destructive/10 [&_svg]:text-destructive`} onClick={run(onDelete)}><Trash2 /> Excluir</button>
        </div>,
        document.body,
      )}
    </>
  );
}

type Modo = "cards" | "lista";

export function ConexoesView({ rows, dono, erro, nome }: { rows: ConexaoRow[]; dono: boolean; erro?: string; nome: string }) {
  const router = useRouter();
  const [view, setViewState] = useState<Modo>("cards");
  const [q, setQ] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [conectar, setConectar] = useState<Preset | null>(null);
  const [editar, setEditar] = useState<{ c: ConexaoRow; passo: number } | null>(null);
  const [fProxy, setFProxy] = useState("");
  const [token, setToken] = useState<ConexaoRow | null>(null);
  const [excluir, setExcluir] = useState<ConexaoRow | null>(null);
  const [tutorial, setTutorial] = useState(false);
  const [syncId, setSyncId] = useState<string | null>(null);
  const [syncing, startSync] = useTransition();
  // preferência guardada no navegador; lida após a montagem para não divergir do HTML do servidor
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (localStorage.getItem("conexoes-view") === "lista") setViewState("lista");
  }, []);
  // sem perfil, o tutorial abre sozinho na primeira vez (como na referência)
  useEffect(() => {
    if (rows.length || !dono || localStorage.getItem(VISTO)) return;
    localStorage.setItem(VISTO, "1");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTutorial(true);
  }, [rows.length, dono]);
  const setView = (v: Modo) => { setViewState(v); localStorage.setItem("conexoes-view", v); };
  const shown = rows.filter((r) => (!fStatus || r.status === fStatus) && fProxy !== "com" && `${r.name} ${r.fbName ?? ""} ${TIPO[r.kind]}`.toLowerCase().includes(q.trim().toLowerCase()));
  const aviso = textoErro(erro);

  // uma sincronização por vez: as server actions da aba rodam em fila, então os outros botões ficam apagados
  const sync = (c: ConexaoRow) => startSync(async () => { setSyncId(c.id); const fd = new FormData(); fd.set("id", c.id); await sincronizar(fd); });
  const reconectar = (c: ConexaoRow) => c.status !== "ok" && (c.kind === "profile"
    ? <form action={conectarPerfil}><Button type="submit" variant="outline" size="sm"><RotateCw /> Reconectar</Button></form>
    : <Button variant="outline" size="sm" onClick={() => setToken(c)}><RotateCw /> Reconectar</Button>);

  const colunas: Column<ConexaoRow>[] = [
    {
      id: "name", header: "Perfil", sortable: true, sortValue: (c) => c.name,
      cell: (c) => (
        <span className="flex items-center gap-3">
          <Avatar nome={c.name} size="size-8" />
          <span><span className="block font-medium">{c.name}</span><span className="block text-xs text-subtle-foreground"><Subnome c={c} /></span></span>
        </span>
      ),
    },
    { id: "status", header: "Status", sortable: true, sortValue: (c) => STATUS[c.status].label, cell: (c) => <Badge cls={STATUS[c.status].cls}>{c.status === "ok" && "✓ "}{STATUS[c.status].label}</Badge> },
    { id: "tipo", header: "Tipo de token", sortable: true, sortValue: (c) => TIPO[c.kind], cell: (c) => <Badge cls="bg-primary/15 text-primary">{TIPO[c.kind]}</Badge> },
    { id: "contas", header: "Contas", sortable: true, sortValue: (c) => c.accounts, cell: (c) => c.accounts },
    { id: "apps", header: "Apps", sortable: true, sortValue: nApps, cell: nApps },
    { id: "paginas", header: "Páginas", sortable: true, sortValue: (c) => c.pages, cell: (c) => c.pages },
    { id: "proxy", header: "Proxy", cell: () => <span className="text-muted-foreground">—</span> },
    { id: "sync", header: "Última sync", sortable: true, sortValue: (c) => c.lastSyncAt, cell: (c) => <span className="whitespace-nowrap text-sm text-muted-foreground">{syncing && syncId === c.id ? "Sincronizando..." : quando(c.lastSyncAt)}</span> },
    { id: "criado", header: "Criado em", sortable: true, sortValue: (c) => c.createdAt, cell: (c) => <span className="whitespace-nowrap text-sm text-muted-foreground">{c.createdAt ? quando(c.createdAt) : "—"}</span> },
    ...(dono ? [{
      id: "acoes", header: "", cell: (c: ConexaoRow) => (
        <div className="flex items-center justify-end gap-2">
          {reconectar(c)}
          <PerfilMenu c={c} busy={syncing} onEdit={() => setEditar({ c, passo: 0 })} onSync={() => sync(c)} onProxy={() => setEditar({ c, passo: 1 })} onDelete={() => setExcluir(c)} />
        </div>
      ),
    } satisfies Column<ConexaoRow>] : []),
  ];

  return (
    <div className="space-y-6">
      {aviso && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{aviso}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{rows.length} {rows.length === 1 ? "perfil conectado" : "perfis conectados"}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => setTutorial(true)} className="h-8 w-[171px] font-medium"><GraduationCap /> Tutorial de conexão</Button>
          <div className="flex h-8 rounded-[8px] bg-secondary" role="group" aria-label="Modo de exibição">
            {([["cards", "Cards", LayoutGrid], ["lista", "Lista", List]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3.5 text-[14px] font-medium transition-colors ${view === id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}><Icon className="size-4" /> {label}</button>
            ))}
          </div>
          {dono && <Button onClick={() => setConectar({})} className="h-10 w-[199px] rounded-[10px] bg-gradient-to-b from-primary to-primary/85 font-medium shadow-[0_0_18px_-4px] shadow-primary/60"><Plus /> Adicionar mais Perfis</Button>}
        </div>
      </div>

      {!rows.length ? (
        <EmptyState icon={Building2} title="Nenhum perfil ainda" text="Conecte um perfil, um usuário do sistema ou um app para sincronizar contas e páginas." action={dono ? <Button onClick={() => setConectar({})}><Plus /> Adicionar perfil</Button> : undefined} />
      ) : view === "lista" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <Filter className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <Select aria-label="Status" value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={`${selectClass} pl-9`}>
                <option value="">Todos os status</option>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </label>
            <label className="relative">
              <IconNetwork className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <Select aria-label="Proxy" value={fProxy} onChange={(e) => setFProxy(e.target.value)} className={`${selectClass} pl-9`}>
                <option value="">Todos os proxies</option>
                <option value="com">Com proxy</option>
                <option value="sem">Sem proxy</option>
              </Select>
            </label>
            <label className="relative ml-auto w-[300px] max-w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, usuário ou email" aria-label="Buscar por nome, usuário ou email" className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40" />
            </label>
          </div>
          <DataTable id="conexoes" columns={colunas} rows={shown} rowKey={(c) => c.id} />
        </div>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,480px),480px))] gap-6">
          {shown.map((c) => (
            <li key={c.id} className="flex min-h-[333px] flex-col rounded-[14px] border border-primary/50 bg-card p-[17px] transition-colors hover:border-primary">
              <div className="flex items-start gap-3">
                <Avatar nome={c.name} size="size-10" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-semibold">{c.name}</p>
                  <p className="flex truncate text-xs text-subtle-foreground"><Subnome c={c} /></p>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  <Badge cls={selo}><IconId />{TIPO[c.kind]}</Badge>
                  <Badge cls={cn(selo, STATUS[c.status].cls, "border-current/30")}>{STATUS[c.status].label}</Badge>
                </div>
              </div>
              <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><Building2 className="size-3.5 text-primary" /><b className="font-medium">{c.accounts}</b> {c.accounts === 1 ? "conta de anúncio" : "contas de anúncio"}</span>
                <span className="inline-flex items-center gap-1.5"><Boxes className="size-3.5 text-primary" /><b className="font-medium">{nApps(c)}</b> app</span>
                <span className="inline-flex items-center gap-1.5"><FileText className="size-3.5 text-primary" /><b className="font-medium">{c.pages}</b> pages</span>
              </p>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3.5" />Última sincronização: {quando(c.lastSyncAt)}</p>
              {dono && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-1.5">
                  <button type="button" onClick={() => setEditar({ c, passo: 1 })} className="inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-accent/50 [&_svg]:size-4"><IconNetwork /><span className="ml-1">Usar um proxy personalizado</span></button>
                </div>
              )}
              {c.lastError && <p className="mt-3 text-sm text-destructive">{c.lastError}</p>}
              {dono && reconectar(c) && <div className="mt-3">{reconectar(c)}</div>}
              <div className="mb-4 mt-4 flex-1 border-t border-border" />
              {dono && (
                <div className="flex flex-nowrap items-center gap-1.5">
                  <Button variant="outline" className="h-8 flex-1 text-[12px] font-medium" onClick={() => setEditar({ c, passo: 0 })}><Pencil /> Editar</Button>
                  <Button variant="outline" className="h-8 flex-1 text-[12px] font-medium" disabled={syncing} title="Sincronizar" onClick={() => sync(c)}>
                    {syncing && syncId === c.id ? <><Loader2 className="animate-spin" /> Sincronizando...</> : <><RefreshCw /> Sincronizar</>}
                  </Button>
                  <Link href={pixelsHref(c)} aria-label="Pixels" title="Pixels" className={cn(buttonVariants({ variant: "outline", size: "icon-sm" }), "h-8 w-9")}><Target /></Link>
                  <Button variant="outline" size="icon-sm" aria-label="Excluir perfil" title="Excluir perfil" onClick={() => setExcluir(c)} className="h-8 w-9 border-destructive/40 text-destructive hover:bg-destructive/15"><Trash2 /></Button>
                </div>
              )}
            </li>
          ))}
          {!shown.length && <li className="text-sm text-muted-foreground">Nada encontrado.</li>}
        </ul>
      )}

      <div className="border-t border-border pt-6">
        <OnboardingVideo className="w-[476px] max-w-full" />
      </div>

      <ConectarModal preset={conectar} onClose={() => setConectar(null)} onDone={() => { setConectar(null); router.refresh(); }} onTutorial={() => { setConectar(null); setTutorial(true); }} />
      {editar && <EditarModal key={`${editar.c.id}-${editar.passo}`} c={editar.c} inicial={editar.passo} onClose={() => setEditar(null)} onDone={() => { setEditar(null); router.refresh(); }} onToken={setToken} />}
      {token && <AtualizarToken key={token.id} c={token} onClose={() => setToken(null)} onDone={() => { setToken(null); router.refresh(); }} />}
      <ExcluirModal c={excluir} onClose={() => setExcluir(null)} />
      <TutorialConexao open={tutorial} nome={nome} onClose={() => setTutorial(false)} onConectado={() => router.refresh()} />
    </div>
  );
}
