"use client";
import { Building2, LayoutGrid, List, Pencil, PlugZap, Plus, RefreshCw, RotateCw, Unplug } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { FilterBar } from "@/components/app/filter-bar";
import { Modal } from "@/components/app/modal";
import { PageCard } from "@/components/app/page-card";
import { Button } from "@/components/ui/button";
import { conectarPerfil, removerConexao, renomearConexao, sincronizar } from "./actions";
import { ConectarModal, type Preset } from "./conectar-modal";
import { RemoverButton } from "./remover-button";

export type ConexaoRow = {
  id: string; kind: "profile" | "system_user" | "app"; name: string; businessId: string | null; appId: string | null;
  permissions: string[]; status: "ok" | "expired" | "error"; lastError: string | null; lastSyncAt: string | null; accounts: number; pages: number;
};

const TIPO = { profile: "Perfil do Facebook", system_user: "Usuário do sistema", app: "App do Facebook" } as const;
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

function Badge({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

export function ConexoesView({ rows, dono, erro }: { rows: ConexaoRow[]; dono: boolean; erro?: string }) {
  const router = useRouter();
  const [view, setView] = useState<"cards" | "lista">("cards");
  const [q, setQ] = useState("");
  const [conectar, setConectar] = useState<Preset | null>(null);
  const [editar, setEditar] = useState<ConexaoRow | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const shown = rows.filter((r) => `${r.name} ${TIPO[r.kind]}`.toLowerCase().includes(q.trim().toLowerCase()));

  const acoes = (c: ConexaoRow) => dono && (
    <div className="flex flex-wrap items-start gap-2">
      <Button variant="outline" size="sm" onClick={() => setEditar(c)}><Pencil /> Editar</Button>
      <form action={sincronizar}>
        <input type="hidden" name="id" value={c.id} />
        <Button type="submit" variant="outline" size="sm"><RefreshCw /> Sincronizar</Button>
      </form>
      {c.status !== "ok" && (c.kind === "profile"
        ? <form action={conectarPerfil}><Button type="submit" variant="outline" size="sm"><RotateCw /> Reconectar</Button></form>
        : <Button variant="outline" size="sm" onClick={() => setConectar({ kind: c.kind, businessId: c.businessId ?? "", appId: c.appId ?? "" })}><RotateCw /> Reconectar</Button>)}
      <RemoverButton id={c.id} nome={c.name} action={removerConexao} />
    </div>
  );

  const colunas: Column<ConexaoRow>[] = [
    { id: "name", header: "Conexão", sortable: true, sortValue: (c) => c.name, cell: (c) => <span className="font-medium">{c.name}</span> },
    { id: "tipo", header: "Tipo", sortable: true, sortValue: (c) => TIPO[c.kind], cell: (c) => TIPO[c.kind] },
    { id: "status", header: "Status", sortable: true, sortValue: (c) => STATUS[c.status].label, cell: (c) => <Badge cls={STATUS[c.status].cls}>{STATUS[c.status].label}</Badge> },
    { id: "contas", header: "Contas", sortable: true, sortValue: (c) => c.accounts, cell: (c) => c.accounts },
    { id: "paginas", header: "Páginas", sortable: true, sortValue: (c) => c.pages, cell: (c) => c.pages },
    { id: "sync", header: "Última sincronização", sortable: true, sortValue: (c) => c.lastSyncAt, cell: (c) => quando(c.lastSyncAt) },
    { id: "perms", header: "Permissões", defaultVisible: false, cell: (c) => c.permissions.map((p) => PERM[p] ?? p).join(", ") || "-" },
    { id: "acoes", header: "Ações", cell: acoes },
  ];

  return (
    <div className="max-w-6xl space-y-4">
      {erro && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}
      <PageCard
        icon={PlugZap} title="Conexões" subtitle={`${rows.length} ${rows.length === 1 ? "conexão" : "conexões"}`}
        actions={<>
          <div className="flex rounded-lg border border-white/8 p-0.5" role="group" aria-label="Modo de exibição">
            {([["cards", "Cartões", LayoutGrid], ["lista", "Lista", List]] as const).map(([id, label, Icon]) => (
              <Button key={id} size="sm" variant={view === id ? "secondary" : "ghost"} aria-pressed={view === id} onClick={() => setView(id)}><Icon /> {label}</Button>
            ))}
          </div>
          <Button variant="outline" size="icon" aria-label="Atualizar" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}><RefreshCw className={refreshing ? "animate-spin" : ""} /></Button>
          {dono && <Button onClick={() => setConectar({})}><Plus /> Conectar</Button>}
        </>}
      >
        <div className="space-y-4">
          {rows.length > 0 && <FilterBar value={q} onChange={setQ} placeholder="Buscar por nome ou tipo" />}
          {!rows.length ? (
            <EmptyState icon={Unplug} title="Nenhuma conexão ainda" text="Conecte um perfil, um usuário do sistema ou um app para sincronizar contas e páginas." action={dono ? <Button onClick={() => setConectar({})}><Plus /> Conectar</Button> : undefined} />
          ) : view === "lista" ? (
            <DataTable id="conexoes" columns={colunas} rows={shown} rowKey={(c) => c.id} />
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {shown.map((c) => (
                <li key={c.id} className="space-y-3 rounded-xl border border-white/8 bg-background/40 p-4 transition-colors hover:border-white/15">
                  <div className="flex items-start gap-3">
                    <span className="bg-brand flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white">{iniciais(c.name) || <Building2 className="size-5" />}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{c.name}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge cls="bg-primary/15 text-primary">{TIPO[c.kind]}</Badge>
                        <Badge cls={STATUS[c.status].cls}>{STATUS[c.status].label}</Badge>
                      </div>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {c.accounts} {c.accounts === 1 ? "conta" : "contas"} · {c.pages} {c.pages === 1 ? "página" : "páginas"} · sincronizada: {quando(c.lastSyncAt)}
                  </p>
                  {c.permissions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {c.permissions.slice(0, 6).map((p) => <span key={p} className="rounded-md bg-muted px-1.5 py-0.5 text-xs">{PERM[p] ?? p}</span>)}
                      {c.permissions.length > 6 && <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs">+{c.permissions.length - 6}</span>}
                    </div>
                  )}
                  {c.lastError && <p className="text-sm text-destructive">{c.lastError}</p>}
                  {acoes(c)}
                </li>
              ))}
              {!shown.length && <li className="text-sm text-muted-foreground">Nada encontrado para essa busca.</li>}
            </ul>
          )}
        </div>
      </PageCard>

      <ConectarModal preset={conectar} onClose={() => setConectar(null)} onDone={() => { setConectar(null); router.refresh(); }} />
      <Renomear c={editar} onClose={() => setEditar(null)} onDone={() => { setEditar(null); router.refresh(); }} />
    </div>
  );
}

function Renomear({ c, onClose, onDone }: { c: ConexaoRow | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [lastId, setLastId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  if (c && c.id !== lastId) { setLastId(c.id); setName(c.name); setError(null); } // reinicia o campo a cada conexão aberta
  return (
    <Modal
      open={!!c} onClose={onClose} title="Renomear conexão" finishLabel="Salvar" busy={busy} error={error}
      finishDisabled={!name.trim()}
      onFinish={() => start(async () => {
        const r = await renomearConexao({ id: c!.id, name });
        if (r.ok) onDone(); else setError(r.error);
      })}
    >
      <label className="block space-y-1.5 text-sm">
        Nome
        <input data-autofocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="h-9 w-full rounded-lg border border-white/8 bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" />
      </label>
    </Modal>
  );
}
