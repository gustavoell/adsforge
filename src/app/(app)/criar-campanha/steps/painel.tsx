import { Film, Image as ImageIcon, X } from "lucide-react";
import { formatBudget, groupsOf } from "@/lib/bulk/plan";
import { liveSummary } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import type { Draft, Lookups, UI } from "../types";

// linha 12px: rótulo apagado, número em negrito; `line` = separador acima
const Row = ({ k, v, strong, blue, line }: { k: string; v: React.ReactNode; strong?: boolean; blue?: boolean; line?: boolean }) => (
  <div className={cn("flex justify-between gap-3", line && "mt-1 border-t border-border pt-1")}>
    <dt className={strong ? "font-semibold" : "text-muted-foreground"}>{k}</dt>
    <dd className={cn("text-right font-semibold tabular-nums", blue && "text-primary")}>{v}</dd>
  </div>
);

// resumo lateral fixo: sempre mostra as linhas (zeradas enquanto a estrutura não vale)
export function Painel({ cfg, ui, lk }: { cfg: Draft; ui: UI; lk: Lookups }) {
  const accounts = cfg.accounts ?? [];
  const live = liveSummary(cfg, cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined);
  const currencies = [...new Set(accounts.map((a) => lk.accounts.find((x) => x.id === a.adAccountId)?.currency).filter((c): c is string => !!c))];
  const total = live?.totalAds ?? 0;
  const orcamento = live?.perCampaign === null
    ? <span className="font-normal text-muted-foreground">Na campanha existente</span>
    : currencies.length && live ? currencies.map((c) => formatBudget(live.perCampaign!, c)).join(" · ") : "—";
  return (
    <aside aria-label="Resumo" className="shrink-0 rounded-[14px] border border-border bg-card p-4">
      <h2 className="mb-3 text-[16px] font-semibold leading-none">Resumo</h2>
      <dl className="text-[12px] leading-5">
        <Row k="Contas" v={accounts.length} />
        <Row k="Criativos" v={cfg.creatives?.length ?? 0} />
        <Row k="Campanhas" v={live?.totalCampaigns ?? 0} />
        <Row k="Conjuntos" v={live?.totalAdsets ?? 0} />
        <Row k="Anúncios/Conjunto" v={+(live?.adsPerAdset ?? 0).toFixed(1)} />
        <Row k="Anúncios" v={total} strong blue line />
        <div className="-mx-2 flex justify-between gap-3 rounded-md bg-primary/10 px-2 py-1">
          <dt className="font-semibold">Total Global</dt>
          <dd className="font-semibold tabular-nums text-primary">{total} {total === 1 ? "anúncio" : "anúncios"}</dd>
        </div>
        <Row k="Orçamento (por campanha)" v={orcamento} line />
      </dl>
    </aside>
  );
}

// no passo 1 é o único cartão da coluna; nos demais fica embaixo do Resumo e ocupa o resto da altura
export function CriativosSelecionados({ cfg, lk, onRemove }: { cfg: Draft; lk: Lookups; onRemove: (id: string) => void }) {
  const byId = new Map(lk.media.map((m) => [m.id, m]));
  const sel = cfg.creatives ?? [];
  return (
    <aside aria-label="Criativos selecionados" className="flex min-h-0 flex-1 flex-col rounded-[14px] border border-border bg-card p-6">
      <h2 className="text-[16px] font-semibold">Criativos Selecionados ({sel.length})</h2>
      {sel.length === 0 ? <p className="mt-3 text-xs text-muted-foreground">Nenhum criativo escolhido ainda.</p> : (
        <ul className="mt-10 max-h-72 space-y-2 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
          {sel.map((id) => {
            const m = byId.get(id);
            const Tipo = m?.kind === "video" ? Film : ImageIcon;
            return (
              <li key={id} className="flex h-16 items-center gap-3 rounded-[10px] bg-muted/40 pl-3 pr-2">
                <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
                  {m?.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt="" className="size-full object-cover" /> : <Tipo className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{m?.name ?? id}</span>
                  <span className="flex items-center gap-1 text-[12px] text-muted-foreground"><Tipo className="size-3" />{m?.kind === "video" ? "Vídeo" : "Imagem"}</span>
                </span>
                <button type="button" aria-label={`Remover ${m?.name ?? "criativo"}`} onClick={() => onRemove(id)} className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"><X className="size-4" /></button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
