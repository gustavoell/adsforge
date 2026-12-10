import { Film } from "lucide-react";
import { IconPhoto, IconX } from "@/components/icons/tabler";
import { groupsOf } from "@/lib/bulk/plan";
import { currencySymbol, liveSummary } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import type { Draft, Lookups, UI } from "../types";
import { Tip } from "@/components/tip";

// "Mídias diferentes por conjunto" distributes per ad
const LEVEL_LABEL: Record<string, string> = { AD: "Por Anúncio", ADSET: "Por Conjunto", CAMPAIGN: "Por Campanha", GROUPS: "Por Anúncio" };

// 12px row: dimmed label, 500 value; `strong` = white 500 label; `allBlue` = the whole row blue; `className` = separator above
const Row = ({ k, v, strong, blue, allBlue, className }: { k: string; v: React.ReactNode; strong?: boolean; blue?: boolean; allBlue?: boolean; className?: string }) => (
  <div className={cn("flex justify-between gap-3", className, allBlue && "font-medium text-primary")}>
    <dt className={allBlue ? undefined : strong ? "font-medium" : "text-muted-foreground"}>{k}</dt>
    <dd className={cn("text-right font-medium", blue && "text-primary")}>{v}</dd>
  </div>
);

// the reference's summary: numbers per campaign (zeroed while the structure isn't valid); budget only when there's a value
export function SummaryPanel({ cfg, ui, lk }: { cfg: Draft; ui: UI; lk: Lookups }) {
  const accounts = cfg.accounts ?? [];
  // without an account the reference already shows the structure of one campaign (and the budget in "$")
  const accts = accounts.length ? accounts : [{ adAccountId: "", pageId: "" }];
  const n = cfg.creatives?.length ?? 0;
  const live = liveSummary({ ...cfg, accounts: accts }, cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined);
  const currencyOf = (id: string) => lk.memberCurrency ?? lk.accounts.find((x) => x.id === id)?.currency ?? null; // with a Default Currency, everything in it
  const currencies = [...new Set(accts.map((a) => currencyOf(a.adAccountId)))];
  const camps = live?.totalCampaigns ?? 0;
  const perCampaign = (x: number) => (camps ? +(x / camps).toFixed(1) : 0);
  const several = camps > 1;
  const total = live?.totalAds ?? 0;
  const budget = live && (live.perCampaign ?? 0) > 0 ? live.perCampaign! : null;
  const perAccount = camps / accts.length;
  // "$ 6.00": symbol + 2 decimals with a dot, like the reference
  const fmt = (value: (c: string | null) => number) => currencies.map((c) => `${currencySymbol(c)} ${value(c).toFixed(2)}`).join(" · ");
  const separator = "mt-2 border-t border-border pt-1";
  return (
    <aside aria-label="Resumo" className="shrink-0 rounded-[14px] border border-border bg-card">
      <h2 className="px-4 py-2.5 text-base font-semibold leading-6">Resumo</h2>
      <dl className="space-y-1 px-4 pb-3.5 pt-2 text-xs leading-4">
        <Row k="Criativos" v={n} />
        {n > 1 && (
          <>
            <Row k="Distribuição" v={<span className="rounded-md border border-border px-2 py-0 text-[10px] font-normal">{LEVEL_LABEL[cfg.creativeLevel ?? "AD"]}</span>} />
            <Row k={cfg.creativeLevel === "CAMPAIGN" ? "Campanhas/Criativo" : "Campanhas"} v={cfg.existingCampaign ? 1 : (cfg.creativeLevel === "CAMPAIGN" ? cfg.campaignsPerCreative : cfg.campaignCount) ?? 1} />
            <Row k="Total Campanhas" v={camps} allBlue />
          </>
        )}
        <Row k={several ? "Conjuntos cada campanha" : "Conjuntos"} v={perCampaign(live?.totalAdsets ?? 0)} />
        <Row k="Anúncios/Conjunto" v={+(live?.adsPerAdset ?? 0).toFixed(1)} />
        <Row k={several ? "Anúncios (por campanha)" : "Anúncios"} v={perCampaign(total)} strong blue className="border-t border-border pt-1" />
        {accounts.length > 0 && (
          <div className="-mx-1 flex justify-between gap-3 rounded-[4px] bg-primary/10 p-1.5">
            <dt className="font-medium">Total Global</dt>
            <dd className="font-medium text-primary">{total} {total === 1 ? "Anúncio" : "Anúncios"}</dd>
          </div>
        )}
        {live?.perCampaign === null && <Row k="Orçamento (por campanha)" v={<span className="font-normal text-muted-foreground">Na campanha existente</span>} className={separator} />}
        {budget !== null && <Row k="Orçamento (por campanha)" v={fmt(() => budget)} className={separator} />}
        {budget !== null && several && <Row k={`Total (${camps} campanhas)`} v={<span className="font-bold">{fmt((c) => budget * perAccount * accts.filter((a) => currencyOf(a.adAccountId) === c).length)}</span>} blue />}
      </dl>
    </aside>
  );
}

// on step 1 it's the column's only card; on the others it sits below the Summary and takes the rest of the height (hidden without creatives)
export function SelectedCreatives({ cfg, lk, onRemove }: { cfg: Draft; lk: Lookups; onRemove: (id: string) => void }) {
  const byId = new Map(lk.media.map((m) => [m.id, m]));
  const nameOf = (id: string) => byId.get(id)?.name ?? id;
  // ordered by name, like the reference (the selection order stored in the draft doesn't change)
  const sel = [...(cfg.creatives ?? [])].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  return (
    <aside aria-label="Criativos selecionados" className="flex min-h-0 flex-1 flex-col rounded-[14px] border border-border bg-card p-6">
      <h2 className="text-base font-semibold leading-6">Criativos Selecionados ({sel.length})</h2>
      <ul className="mt-11 max-h-72 space-y-2 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
        {sel.map((id) => {
          const m = byId.get(id);
          const KindIcon = m?.kind === "video" ? Film : IconPhoto;
          return (
            <li key={id} className="flex items-center gap-3 rounded-lg bg-muted/50 p-2 transition-colors duration-150 hover:bg-muted">
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-muted text-muted-foreground">
                {m?.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt="" className="size-full object-contain" /> : <KindIcon className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                {/* name without the extension, like the reference (the tip shows the full name) */}
                <span className="block break-all text-sm font-medium" title={nameOf(id)}>{nameOf(id).replace(/\.[a-z0-9]{2,5}$/i, "")}</span>
                <span className="flex items-center gap-1 text-xs leading-4 text-muted-foreground"><KindIcon className="size-3" />{m?.kind === "video" ? "Vídeo" : "Imagem"}</span>
              </span>
              <Tip text="Remover da seleção">
                <button type="button" aria-label={`Remover ${nameOf(id)} da seleção`} onClick={() => onRemove(id)} className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-muted-foreground outline-none transition-[color,box-shadow] hover:bg-accent/50 hover:text-destructive focus-visible:ring-[3px] focus-visible:ring-ring/50"><IconX className="size-4" /></button>
              </Tip>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
