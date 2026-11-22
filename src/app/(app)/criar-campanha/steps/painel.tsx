import { Film, Image as ImageIcon, X } from "lucide-react";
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
    <aside aria-label="Resumo" className="space-y-2 rounded-[14px] border border-border bg-card p-4">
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

export function CriativosSelecionados({ cfg, lk, onRemove }: { cfg: Draft; lk: Lookups; onRemove: (id: string) => void }) {
  const byId = new Map(lk.media.map((m) => [m.id, m]));
  const sel = cfg.creatives ?? [];
  return (
    <aside aria-label="Criativos selecionados" className="space-y-2 rounded-[14px] border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">Criativos selecionados ({sel.length})</h2>
      {sel.length === 0 && <p className="text-xs text-muted-foreground">Nenhum criativo escolhido ainda.</p>}
      <ul className="max-h-72 space-y-1.5 overflow-auto">
        {sel.map((id) => {
          const m = byId.get(id);
          return (
            <li key={id} className="flex items-center gap-2 text-xs">
              <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
                {m?.thumb ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.thumb} alt="" className="size-full object-cover" /> : m?.kind === "video" ? <Film className="size-4" /> : <ImageIcon className="size-4" />}
              </span>
              <span className="min-w-0 flex-1"><span className="block truncate">{m?.name ?? id}</span><span className="text-[11px] text-muted-foreground">{m?.kind === "video" ? "Vídeo" : "Imagem"}</span></span>
              <button type="button" aria-label={`Remover ${m?.name ?? "criativo"}`} onClick={() => onRemove(id)} className="rounded p-1 text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"><X className="size-3.5" /></button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
