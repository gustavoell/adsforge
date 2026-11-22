import { formatBudget, groupsOf } from "@/lib/bulk/plan";
import { liveSummary } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import type { Draft, Lookups, UI } from "../types";

const Row = ({ k, v, primary }: { k: string; v: number; primary?: boolean }) => (
  <div className={cn("flex justify-between", primary && "font-semibold text-primary")}><dt className={primary ? undefined : "text-muted-foreground"}>{k}</dt><dd className="tabular-nums">{v}</dd></div>
);

// resumo lateral fixo: sempre mostra as linhas (zeradas enquanto a estrutura não vale)
export function Painel({ cfg, ui, lk }: { cfg: Draft; ui: UI; lk: Lookups }) {
  const accounts = cfg.accounts ?? [];
  const live = liveSummary(cfg, cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined);
  const currencies = [...new Set(accounts.map((a) => lk.accounts.find((x) => x.id === a.adAccountId)?.currency).filter((c): c is string => !!c))];
  return (
    <aside aria-label="Resumo" className="space-y-2 rounded-xl border border-white/8 bg-card p-4 lg:sticky lg:top-4">
      <h2 className="text-sm font-semibold">Resumo</h2>
      <dl className="space-y-1 text-xs">
        <Row k="Contas" v={accounts.length} />
        <Row k="Criativos" v={cfg.creatives?.length ?? 0} />
        <Row k="Campanhas" v={live?.totalCampaigns ?? 0} />
        <Row k="Conjuntos" v={live?.totalAdsets ?? 0} />
        <Row k="Anúncios por conjunto" v={+(live?.adsPerAdset ?? 0).toFixed(1)} />
        <Row k="Anúncios" v={live?.totalAds ?? 0} />
        <div className="my-1.5 border-t border-white/10" />
        <Row k="Total" v={live?.totalAds ?? 0} primary />
        <div className="my-1.5 border-t border-white/10" />
        <dt className="text-muted-foreground">Orçamento por campanha</dt>
        {live?.perCampaign === null
          ? <dd className="text-muted-foreground">Definido na campanha existente</dd>
          : currencies.length && live
            ? currencies.map((c) => <dd key={c} className="flex justify-between tabular-nums"><span className="text-muted-foreground">{c}</span><span>{formatBudget(live.perCampaign!, c)}</span></dd>)
            : <dd className="text-muted-foreground">—</dd>}
      </dl>
    </aside>
  );
}
