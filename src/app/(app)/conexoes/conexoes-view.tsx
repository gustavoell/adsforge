"use client";
import { Building2, Clock, FileText, Filter, GraduationCap, LayoutGrid, List, Pencil, Plus, RefreshCw, RotateCw, Search, Tag, Unplug } from "lucide-react";
import Link from "next/link";
import { OnboardingVideo } from "@/components/onboarding-video";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { conectarPerfil, removerConexao, sincronizar } from "./actions";
import { ConectarModal, type Preset } from "./conectar-modal";
import { EditarModal } from "./editar-modal";
import { RemoverButton } from "./remover-button";
import { Select } from "@/components/app/select";

export type ConexaoRow = {
  id: string; kind: "profile" | "system_user" | "app"; name: string; businessId: string | null; appId: string | null;
  permissions: string[]; status: "ok" | "expired" | "error"; lastError: string | null; lastSyncAt: string | null; accounts: number; pages: number;
};

const TIPO = { profile: "Perfil", system_user: "Usuário do sistema", app: "App" } as const;
const STATUS = {
  ok: { label: "Ativa", cls: "bg-emerald-500/15 text-emerald-400" },
  expired: { label: "Vencida", cls: "bg-amber-500/15 text-amber-400" },
  error: { label: "Erro", cls: "bg-destructive/15 text-destructive" },
} as const;
const PERM: Record<string, string> = {
  ads_management: "Gerenciar anúncios", ads_read: "Ler anúncios", business_management: "Gerenciar negócios",
  pages_show_list: "Listar páginas", pages_read_engagement: "Ler páginas", pages_manage_ads: "Anúncios de páginas", instagram_basic: "Instagram",
};
const quando = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR") : "nunca");
const iniciais = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
const subnome = (c: ConexaoRow) => (c.businessId ? `BM ${c.businessId}` : c.appId ? `App ${c.appId}` : TIPO[c.kind]);

function Badge({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

function Avatar({ nome, size }: { nome: string; size: string }) {
  return <span className={`bg-brand flex ${size} shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white`}>{iniciais(nome) || <Building2 className="size-5" />}</span>;
}

type Modo = "cards" | "lista";

export function ConexoesView({ rows, dono, erro }: { rows: ConexaoRow[]; dono: boolean; erro?: string }) {
  const router = useRouter();
  const [view, setViewState] = useState<Modo>("cards");
  const [q, setQ] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fTipo, setFTipo] = useState("");
  const [conectar, setConectar] = useState<Preset | null>(null);
  const [editar, setEditar] = useState<ConexaoRow | null>(null);
  // preferência guardada no navegador; lida após a montagem para não divergir do HTML do servidor
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (localStorage.getItem("conexoes-view") === "lista") setViewState("lista");
  }, []);
  const setView = (v: Modo) => { setViewState(v); localStorage.setItem("conexoes-view", v); };
  const shown = rows.filter((r) => (!fStatus || r.status === fStatus) && (!fTipo || r.kind === fTipo) && `${r.name} ${TIPO[r.kind]}`.toLowerCase().includes(q.trim().toLowerCase()));

  const reconectar = (c: ConexaoRow) => c.status !== "ok" && (c.kind === "profile"
    ? <form action={conectarPerfil}><Button type="submit" variant="outline" size="sm"><RotateCw /> Reconectar</Button></form>
    : <Button variant="outline" size="sm" onClick={() => setConectar({ kind: c.kind, businessId: c.businessId ?? "", appId: c.appId ?? "" })}><RotateCw /> Reconectar</Button>);

  const colunas: Column<ConexaoRow>[] = [
    {
      id: "name", header: "Perfil", sortable: true, sortValue: (c) => c.name,
      cell: (c) => (
        <span className="flex items-center gap-3">
          <Avatar nome={c.name} size="size-8" />
          <span><span className="block font-medium">{c.name}</span><span className="block text-xs text-subtle-foreground">{subnome(c)}</span></span>
        </span>
      ),
    },
    { id: "status", header: "Status", sortable: true, sortValue: (c) => STATUS[c.status].label, cell: (c) => <Badge cls={STATUS[c.status].cls}>{c.status === "ok" && "✓ "}{STATUS[c.status].label}</Badge> },
    { id: "tipo", header: "Tipo de token", sortable: true, sortValue: (c) => TIPO[c.kind], cell: (c) => <Badge cls="bg-primary/15 text-primary">{TIPO[c.kind]}</Badge> },
    { id: "contas", header: "Contas", sortable: true, sortValue: (c) => c.accounts, cell: (c) => c.accounts },
    { id: "paginas", header: "Páginas", sortable: true, sortValue: (c) => c.pages, cell: (c) => c.pages },
    { id: "sync", header: "Última sync", sortable: true, sortValue: (c) => c.lastSyncAt, cell: (c) => quando(c.lastSyncAt) },
    { id: "perms", header: "Permissões", defaultVisible: false, cell: (c) => c.permissions.map((p) => PERM[p] ?? p).join(", ") || "-" },
    ...(dono ? [{
      id: "acoes", header: "Ações", cell: (c: ConexaoRow) => (
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditar(c)}><Pencil /> Editar</Button>
          <form action={sincronizar}><input type="hidden" name="id" value={c.id} /><Button type="submit" variant="outline" size="sm"><RefreshCw /> Sincronizar</Button></form>
          {reconectar(c)}
          <RemoverButton id={c.id} nome={c.name} action={removerConexao} />
        </div>
      ),
    } satisfies Column<ConexaoRow>] : []),
  ];

  return (
    <div className="space-y-6">
      {erro && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{rows.length} {rows.length === 1 ? "perfil conectado" : "perfis conectados"}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/tutoriais/conectar-perfil" className={`${buttonVariants({ variant: "outline" })} h-8 w-[171px] font-medium`}><GraduationCap /> Tutorial de conexão</Link>
          <div className="flex h-8 rounded-[8px] bg-secondary" role="group" aria-label="Modo de exibição">
            {([["cards", "Cards", LayoutGrid], ["lista", "Lista", List]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3.5 text-[14px] font-medium transition-colors ${view === id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}><Icon className="size-4" /> {label}</button>
            ))}
          </div>
          {dono && <Button onClick={() => setConectar({})} className="h-10 w-[199px] rounded-[10px] bg-gradient-to-b from-primary to-primary/85 font-medium shadow-[0_0_18px_-4px] shadow-primary/60"><Plus /> Adicionar mais Perfis</Button>}
        </div>
      </div>

      {!rows.length ? (
        <EmptyState icon={Unplug} title="Nenhum perfil ainda" text="Conecte um perfil, um usuário do sistema ou um app para sincronizar contas e páginas." action={dono ? <Button onClick={() => setConectar({})}><Plus /> Adicionar perfil</Button> : undefined} />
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
              <Tag className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <Select aria-label="Tipo" value={fTipo} onChange={(e) => setFTipo(e.target.value)} className={`${selectClass} pl-9`}>
                <option value="">Todos os tipos</option>
                {Object.entries(TIPO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </label>
            <label className="relative ml-auto w-[300px] max-w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar perfil..." aria-label="Buscar perfil" className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40" />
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
                  <p className="truncate text-xs text-subtle-foreground">{subnome(c)}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  <Badge cls="bg-primary/15 text-primary">{TIPO[c.kind]}</Badge>
                  <Badge cls={STATUS[c.status].cls}>{STATUS[c.status].label}</Badge>
                </div>
              </div>
              <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><Building2 className="size-3.5 text-primary" />{c.accounts} {c.accounts === 1 ? "conta de anúncio" : "contas de anúncio"}</span>
                <span className="inline-flex items-center gap-1.5"><FileText className="size-3.5 text-primary" />{c.pages} {c.pages === 1 ? "page" : "pages"}</span>
              </p>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3.5" />Última sincronização: {quando(c.lastSyncAt)}</p>
              {c.lastError && <p className="mt-3 text-sm text-destructive">{c.lastError}</p>}
              <div className="mb-4 mt-4 flex-1 border-t border-border" />
              {dono && (
                <div className="flex items-center gap-2">
                  <Button variant="outline" className="h-8 w-[178px] text-[12px] font-medium" onClick={() => setEditar(c)}><Pencil /> Editar</Button>
                  <form action={sincronizar}><input type="hidden" name="id" value={c.id} /><Button type="submit" variant="outline" className="h-8 w-[178px] text-[12px] font-medium"><RefreshCw /> Sincronizar</Button></form>
                  {reconectar(c)}
                  <RemoverButton id={c.id} nome={c.name} action={removerConexao} />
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

      <ConectarModal preset={conectar} onClose={() => setConectar(null)} onDone={() => { setConectar(null); router.refresh(); }} />
      <EditarModal c={editar} permLabel={(p) => PERM[p] ?? p} onClose={() => setEditar(null)} onDone={() => { setEditar(null); router.refresh(); }} onReconectar={(c) => { setEditar(null); setConectar({ kind: c.kind, businessId: c.businessId ?? "", appId: c.appId ?? "" }); }} />
    </div>
  );
}
