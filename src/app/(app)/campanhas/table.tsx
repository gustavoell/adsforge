"use client";
import { Bookmark, Filter, Folder, LayoutGrid, Megaphone, Pencil, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { ActionButton } from "@/components/action-button";
import { DataTable, type Column } from "@/components/app/data-table";
import { selectClass } from "@/components/app/filter-bar";
import type { Option } from "@/components/app/multi-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { contagens, FILTROS_PADRAO, filtrar, loadVisoes, saveVisao, VISOES, type Filtros, type VisaoSalva } from "@/lib/campanhas";
import { PERIODS, type BudgetKind, type Period } from "@/lib/meta/manage";
import { cn } from "@/lib/utils";
import { AccountPicker, DuplicacoesButton, PeriodPicker, type Duplicacao } from "./filtros-ui";
import { deleteObject, duplicateCampaign, setBudget, setStatus } from "./actions";
import { Select } from "@/components/app/select";

export type Row = {
  id: string; accountId: string; accountName: string; currency: string; name: string; status: string; effective: string;
  canAct: boolean; budgetKind: BudgetKind | null; budgetLabel: string; budgetAmount: number; bid: string;
  spend: number; impressions: number; reach: number; frequency: number; ctr: number; cpc: number; clicks: number; linkClicks: number;
  results: number | null; reasons: string[];
};
type Level = "campaign" | "adset" | "ad";

const EFFECTIVE: Record<string, string> = {
  ACTIVE: "Ativo", PAUSED: "Pausado", DISAPPROVED: "Reprovado", WITH_ISSUES: "Com problemas", PENDING_REVIEW: "Em análise",
  CAMPAIGN_PAUSED: "Campanha pausada", ADSET_PAUSED: "Conjunto pausado", IN_PROCESS: "Processando", PREAPPROVED: "Pré-aprovado", PENDING_BILLING_INFO: "Pagamento pendente",
};
const LEVEL_LABEL: Record<Level, string> = { campaign: "Campanhas", adset: "Conjuntos", ad: "Anúncios" };
const int = (v: number) => new Intl.NumberFormat("pt-BR").format(v);
const dec = (v: number, d = 2) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
const money = (v: number, cur: string) => { try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v); } catch { return `${dec(v)} ${cur}`; } };
const W = (w: number, c: ReactNode) => <div style={{ minWidth: w }}>{c}</div>; // largura da referência (DataTable não aceita largura)
const custo = (r: Row) => (r.results ? r.spend / r.results : null);

function BudgetEdit({ row, level }: { row: Row; level: "campaign" | "adset" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(row.budgetAmount));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!row.budgetKind) return <span className="text-muted-foreground">{level === "campaign" ? "No conjunto" : "—"}</span>;
  const kind = row.budgetKind;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        <span className="whitespace-nowrap">{row.budgetLabel}</span>
        {row.canAct && <Button type="button" variant="ghost" size="icon-xs" title="Editar orçamento" aria-label="Editar orçamento" onClick={() => setOpen(!open)}><Pencil /></Button>}
      </div>
      {open && (
        <div className="flex items-center gap-1">
          <input type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} className="h-7 w-24 rounded-lg border border-white/8 bg-background px-2 text-sm" aria-label="Novo orçamento" />
          <Button type="button" size="xs" disabled={pending} onClick={() => {
            setError(null);
            start(async () => {
              const r = await setBudget(row.accountId, level, row.id, kind, Number(value.replace(",", ".")));
              if (r.ok) setOpen(false); else setError(r.error);
              router.refresh();
            });
          }}>{pending ? "..." : "Salvar"}</Button>
        </div>
      )}
      {error && <p className="max-w-48 text-xs text-destructive">{error}</p>}
    </div>
  );
}

function columnsFor(level: Level): Column<Row>[] {
  const num = (id: string, header: string, get: (r: Row) => number | null, fmt: (v: number, r: Row) => string, defaultVisible = true, w = 0): Column<Row> => ({
    id, header, sortable: true, sortValue: get, defaultVisible, cell: (r) => { const v = get(r); return W(w, v == null ? "—" : fmt(v, r)); },
  });
  return [
    {
      id: "nome", header: level === "campaign" ? "Campanha" : level === "adset" ? "Conjunto" : "Anúncio", sortable: true, sortValue: (r) => r.name,
      cell: (r) => (
        <div className="min-w-[280px] max-w-[280px]">
          <div className="font-medium">{r.name}</div>
          <div className="text-xs text-muted-foreground">{r.accountName}</div>
          {r.reasons.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-destructive">{r.reasons.map((m) => <li key={m}>{m}</li>)}</ul>}
        </div>
      ),
    },
    {
      id: "veiculacao", header: "Veiculação", sortable: true, sortValue: (r) => r.effective,
      cell: (r) => {
        const on = r.status === "ACTIVE";
        return (
          <div className="flex min-w-[160px] items-center gap-2">
            {r.canAct && (
              <ActionButton
                variant="ghost" size="xs" title={on ? "Pausar" : "Ativar"}
                confirmText={on ? undefined : `Ativar “${r.name}”? Ele volta a gastar orçamento.`}
                run={() => setStatus(r.accountId, level, r.id, on ? "PAUSED" : "ACTIVE")}
              >
                <span className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 ${on ? "justify-end bg-primary" : "justify-start bg-muted-foreground/40"}`}>
                  <span className="size-3 rounded-full bg-background" />
                </span>
              </ActionButton>
            )}
            <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${r.effective === "DISAPPROVED" ? "bg-destructive/10 text-destructive" : "bg-muted"}`}>{EFFECTIVE[r.effective] ?? "Outro"}</span>
          </div>
        );
      },
    },
    ...(level !== "ad" ? [{ id: "orcamento", header: "Orçamento", sortable: true, sortValue: (r: Row) => r.budgetAmount, cell: (r: Row) => W(114, <BudgetEdit row={r} level={level} />) } satisfies Column<Row>] : []),
    ...(level !== "ad" ? [{ id: "lance", header: "Lance", defaultVisible: false, cell: (r: Row) => W(150, r.bid || "—") } satisfies Column<Row>] : []),
    num("resultados", "Resultados", (r) => r.results, (v) => int(v)),
    num("custo", "Custo por resultado", custo, (v, r) => money(v, r.currency)),
    num("gasto", "Gasto", (r) => r.spend, (v, r) => money(v, r.currency), true, 100),
    num("impressoes", "Impressões", (r) => r.impressions, int, true, 114),
    num("alcance", "Alcance", (r) => r.reach, int, false, 100),
    num("frequencia", "Frequência", (r) => r.frequency, (v) => dec(v), false, 112),
    num("ctr", "CTR", (r) => r.ctr, (v) => `${dec(v)}%`, true, 70),
    num("cpc", "CPC", (r) => r.cpc, (v, r) => money(v, r.currency), true, 119),
    num("cliques", "Cliques", (r) => r.clicks, int, false),
    num("cliques_link", "Cliques no link", (r) => r.linkClicks, int, false, 139),
    {
      id: "acoes", header: "Ações",
      cell: (r) => r.canAct && (
        <div className="flex gap-1">
          {level === "campaign" && <ActionButton size="xs" confirmText={`Duplicar “${r.name}” com tudo dentro? A cópia nasce pausada.`} run={() => duplicateCampaign(r.accountId, r.id)}>Duplicar</ActionButton>}
          <ActionButton size="xs" variant="destructive" confirmText={`Excluir “${r.name}” na Meta? Isso não pode ser desfeito.`} run={() => deleteObject(r.accountId, level, r.id)}>Excluir</ActionButton>
        </div>
      ),
    },
  ];
}

export function CampanhasView({ rows, level, periodo, contas, selecionadas, totals, errors, truncado, range, duplicacoes }: {
  rows: Row[]; level: Level; periodo: Period; range: { since: string; until: string } | null; duplicacoes: Duplicacao[]; contas: Option[]; selecionadas: string[]; totals: Record<Level, number>; errors: string[]; truncado: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState<Filtros>({ ...FILTROS_PADRAO, periodo, contas: selecionadas });
  const [salvas, setSalvas] = useState<VisaoSalva[]>([]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
  useEffect(() => { try { setSalvas(loadVisoes(window.localStorage)); } catch { /* acesso bloqueado */ } }, []);

  const go = (o: { aba?: Level; contas?: string[]; periodo?: string; de?: string; ate?: string }) => {
    const p = new URLSearchParams({ aba: o.aba ?? level, periodo: o.periodo ?? periodo });
    // preset escolhido descarta o intervalo; troca de aba/contas mantém
    const de = o.de ?? (o.periodo ? undefined : range?.since);
    const ate = o.ate ?? (o.periodo ? undefined : range?.until);
    if (de && ate) { p.set("de", de); p.set("ate", ate); }
    const c = o.contas ?? selecionadas;
    if (c.length) p.set("contas", c.join(","));
    router.push(`/campanhas?${p}`);
  };
  // conta e período vêm da Meta (recarrega a página); o resto filtra aqui mesmo
  const aplicarFonte = (n: Filtros) => {
    if (n.periodo !== periodo || n.contas.join() !== selecionadas.join()) go({ contas: n.contas, periodo: n.periodo });
  };

  const colunas = useMemo(() => columnsFor(level), [level]);
  const shown = useMemo(() => filtrar(rows, f), [rows, f]);
  const cont = useMemo(() => contagens(rows), [rows]);
  const reprovados = rows.filter((r) => r.effective === "DISAPPROVED").length;
  const set = (p: Partial<Filtros>) => setF({ ...f, ...p });
  const salvar = () => {
    const nome = window.prompt("Nome da visão:");
    if (nome) try { setSalvas(saveVisao(window.localStorage, nome, f)); } catch { /* acesso bloqueado */ }
  };
  const ICON = { campaign: Folder, adset: LayoutGrid, ad: Megaphone } as const;
  const pendente = f.contas.join() !== selecionadas.join();
  const chip = (on: boolean) => cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs transition-colors", on ? "border-primary bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground");

  const sel = "h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none transition-colors hover:border-primary/50 focus-visible:border-ring";
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-6">
      <h1 className="sr-only">Campanhas</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-muted-foreground">{totals.campaign} {totals.campaign === 1 ? "campanha" : "campanhas"} • {totals.adset} {totals.adset === 1 ? "conjunto" : "conjuntos"} • {totals.ad} {totals.ad === 1 ? "anúncio" : "anúncios"}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/metricas" className={buttonVariants({ variant: "outline", size: "sm" })}>Métricas</Link>
          <DuplicacoesButton itens={duplicacoes} />
          <Link href="/criar-campanha" className={buttonVariants({ className: "w-[150px]" })}><Plus /> Nova Campanha</Link>
        </div>
      </div>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <AccountPicker contas={contas} value={f.contas} onChange={(c) => set({ contas: c })} />
          {pendente && <Button type="button" onClick={() => aplicarFonte(f)}>Aplicar contas</Button>}
          <PeriodPicker periodo={periodo} range={range} onPreset={(p) => go({ periodo: p })} onRange={(de, ate) => go({ de, ate })} />
          <label className="relative block w-[200px]">
            <Filter className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
            <Select aria-label="Status" className={cn(selectClass, "w-full pl-9")} value={f.status} onChange={(e) => set({ status: e.target.value as Filtros["status"] })}>
              <option value="todos">Todos os status</option><option value="ativas">Ativas</option><option value="pausadas">Pausadas</option>
            </Select>
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.reprovados} onChange={(e) => set({ reprovados: e.target.checked })} /> Só reprovados</label>
          <label className="relative ml-auto block w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
            <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Buscar por nome ou ID" aria-label="Buscar por nome ou ID" className={sel} />
          </label>
        </div>

        <div className="space-y-3">
          <div role="tablist" className="flex items-center gap-2">
            {(Object.keys(LEVEL_LABEL) as Level[]).map((l) => {
              const Icon = ICON[l];
              return (
                <button key={l} role="tab" type="button" aria-selected={level === l} onClick={() => go({ aba: l })}
                  className={cn("flex items-center gap-2 rounded-[8px] px-4 text-[14px] font-medium transition-colors", level === l ? "h-[38px] bg-background text-foreground" : "h-9 bg-muted/30 text-muted-foreground hover:text-foreground")}>
                  <Icon className="size-4" />{LEVEL_LABEL[l]}
                  <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums">{l === level ? rows.length : totals[l]}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Visões</span>
            {VISOES.map((v) => (
              <button key={v.id} type="button" aria-pressed={f.visao === v.id} onClick={() => set({ visao: v.id })} className={chip(f.visao === v.id)}>
                {v.label} <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{cont[v.id]}</span>
              </button>
            ))}
            {salvas.map((s) => (
              <button key={s.name} type="button" onClick={() => { setF(s.filtros); aplicarFonte(s.filtros); }} className={chip(false)}>
                <Bookmark className="size-3" /> {s.name} <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{filtrar(rows, s.filtros).length}</span>
              </button>
            ))}
            <Button type="button" variant="ghost" size="sm" onClick={salvar}><Bookmark /> Salvar visão</Button>
          </div>

          {truncado && <p className="text-sm text-muted-foreground">Mostrando as primeiras 15 contas; escolha contas para ver as outras.</p>}
          {errors.map((e) => <p key={e} className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{e}</p>)}
          {reprovados > 0 && <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{reprovados} {reprovados === 1 ? "item reprovado" : "itens reprovados"}; o motivo aparece embaixo do nome.</p>}
          <DataTable id={`campanhas-${level}`} columns={colunas} rows={shown} rowKey={(r) => r.id} empty={<><span className="block text-sm text-foreground">{level === "campaign" ? "Nenhuma campanha encontrada" : level === "adset" ? "Nenhum conjunto encontrado" : "Nenhum anúncio encontrado"}</span><span className="block text-xs">Tente ajustar os filtros ou criar um novo item</span></>} />
        </div>
      </div>
    </section>
  );
}
