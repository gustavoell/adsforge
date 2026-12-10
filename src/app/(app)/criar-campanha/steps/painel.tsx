import { Film } from "lucide-react";
import { IconPhoto, IconX } from "@/components/icons/tabler";
import { groupsOf } from "@/lib/bulk/plan";
import { currencySymbol, liveSummary } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import type { Draft, Lookups, UI } from "../types";
import { Dica } from "@/components/dica";

// "Mídias diferentes por conjunto" distribui por anúncio
const NIVEL: Record<string, string> = { AD: "Por Anúncio", ADSET: "Por Conjunto", CAMPAIGN: "Por Campanha", GROUPS: "Por Anúncio" };

// linha 12px: rótulo apagado, valor 500; `strong` = rótulo branco 500; `todaAzul` = a linha inteira azul; `className` = separador acima
const Row = ({ k, v, strong, blue, todaAzul, className }: { k: string; v: React.ReactNode; strong?: boolean; blue?: boolean; todaAzul?: boolean; className?: string }) => (
  <div className={cn("flex justify-between gap-3", className, todaAzul && "font-medium text-primary")}>
    <dt className={todaAzul ? undefined : strong ? "font-medium" : "text-muted-foreground"}>{k}</dt>
    <dd className={cn("text-right font-medium", blue && "text-primary")}>{v}</dd>
  </div>
);

// resumo da referência: números por campanha (zerados enquanto a estrutura não vale); orçamento só quando há valor
export function Painel({ cfg, ui, lk }: { cfg: Draft; ui: UI; lk: Lookups }) {
  const accounts = cfg.accounts ?? [];
  // sem conta a referência já mostra a estrutura de uma campanha (e o orçamento em "$")
  const contas = accounts.length ? accounts : [{ adAccountId: "", pageId: "" }];
  const n = cfg.creatives?.length ?? 0;
  const live = liveSummary({ ...cfg, accounts: contas }, cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined);
  const moeda = (id: string) => lk.moedaMembro ?? lk.accounts.find((x) => x.id === id)?.currency ?? null; // com Moeda Padrão, tudo nela
  const currencies = [...new Set(contas.map((a) => moeda(a.adAccountId)))];
  const camps = live?.totalCampaigns ?? 0;
  const porCampanha = (x: number) => (camps ? +(x / camps).toFixed(1) : 0);
  const varias = camps > 1;
  const total = live?.totalAds ?? 0;
  const orc = live && (live.perCampaign ?? 0) > 0 ? live.perCampaign! : null;
  const porConta = camps / contas.length;
  // "$ 6.00": símbolo + 2 casas com ponto, como na referência
  const fmt = (valor: (c: string | null) => number) => currencies.map((c) => `${currencySymbol(c)} ${valor(c).toFixed(2)}`).join(" · ");
  const separador = "mt-2 border-t border-border pt-1";
  return (
    <aside aria-label="Resumo" className="shrink-0 rounded-[14px] border border-border bg-card shadow-sm">
      <h2 className="px-4 py-2.5 text-base font-semibold leading-6">Resumo</h2>
      <dl className="space-y-1 px-4 pb-3.5 pt-2 text-xs leading-4">
        <Row k="Criativos" v={n} />
        {n > 1 && (
          <>
            <Row k="Distribuição" v={<span className="rounded-md border border-border px-2 py-0 text-[10px] font-normal">{NIVEL[cfg.creativeLevel ?? "AD"]}</span>} />
            <Row k={cfg.creativeLevel === "CAMPAIGN" ? "Campanhas/Criativo" : "Campanhas"} v={cfg.existingCampaign ? 1 : (cfg.creativeLevel === "CAMPAIGN" ? cfg.campaignsPerCreative : cfg.campaignCount) ?? 1} />
            <Row k="Total Campanhas" v={camps} todaAzul />
          </>
        )}
        <Row k={varias ? "Conjuntos cada campanha" : "Conjuntos"} v={porCampanha(live?.totalAdsets ?? 0)} />
        <Row k="Anúncios/Conjunto" v={+(live?.adsPerAdset ?? 0).toFixed(1)} />
        <Row k={varias ? "Anúncios (por campanha)" : "Anúncios"} v={porCampanha(total)} strong blue className="border-t border-border pt-1" />
        {accounts.length > 0 && (
          <div className="-mx-1 flex justify-between gap-3 rounded-[4px] bg-primary/10 p-1.5">
            <dt className="font-medium">Total Global</dt>
            <dd className="font-medium text-primary">{total} {total === 1 ? "Anúncio" : "Anúncios"}</dd>
          </div>
        )}
        {live?.perCampaign === null && <Row k="Orçamento (por campanha)" v={<span className="font-normal text-muted-foreground">Na campanha existente</span>} className={separador} />}
        {orc !== null && <Row k="Orçamento (por campanha)" v={fmt(() => orc)} className={separador} />}
        {orc !== null && varias && <Row k={`Total (${camps} campanhas)`} v={<span className="font-bold">{fmt((c) => orc * porConta * contas.filter((a) => moeda(a.adAccountId) === c).length)}</span>} blue />}
      </dl>
    </aside>
  );
}

// no passo 1 é o único cartão da coluna; nos demais fica embaixo do Resumo e ocupa o resto da altura (some sem criativos)
export function CriativosSelecionados({ cfg, lk, onRemove }: { cfg: Draft; lk: Lookups; onRemove: (id: string) => void }) {
  const byId = new Map(lk.media.map((m) => [m.id, m]));
  const nome = (id: string) => byId.get(id)?.name ?? id;
  // em ordem de nome, como na referência (a ordem de seleção guardada no rascunho não muda)
  const sel = [...(cfg.creatives ?? [])].sort((a, b) => nome(a).localeCompare(nome(b)));
  return (
    <aside aria-label="Criativos selecionados" className="flex min-h-0 flex-1 flex-col rounded-[14px] border border-border bg-card p-6 shadow-sm">
      <h2 className="text-base font-semibold leading-6">Criativos Selecionados ({sel.length})</h2>
      <ul className="mt-11 max-h-72 space-y-2 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
        {sel.map((id) => {
          const m = byId.get(id);
          const Tipo = m?.kind === "video" ? Film : IconPhoto;
          return (
            <li key={id} className="flex items-center gap-3 rounded-lg bg-muted/50 p-2 transition-colors duration-150 hover:bg-muted">
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-muted text-muted-foreground">
                {m?.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt="" className="size-full object-contain" /> : <Tipo className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                {/* nome sem a extensão, como na referência (a dica mostra o nome completo) */}
                <span className="block break-all text-sm font-medium" title={nome(id)}>{nome(id).replace(/\.[a-z0-9]{2,5}$/i, "")}</span>
                <span className="flex items-center gap-1 text-xs leading-4 text-muted-foreground"><Tipo className="size-3" />{m?.kind === "video" ? "Vídeo" : "Imagem"}</span>
              </span>
              <Dica text="Remover da seleção">
                <button type="button" aria-label={`Remover ${nome(id)} da seleção`} onClick={() => onRemove(id)} className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-muted-foreground outline-none transition-[color,box-shadow] hover:bg-accent/50 hover:text-destructive focus-visible:ring-[3px] focus-visible:ring-ring/50"><IconX className="size-4" /></button>
              </Dica>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
