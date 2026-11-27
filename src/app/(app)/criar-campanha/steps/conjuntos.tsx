"use client";
import { Layers, MousePointerClick, RefreshCw, Tag, Target, Wallet, Wand2 } from "lucide-react";
import { useState } from "react";
import { propagatePixel, groupsOf } from "@/lib/bulk/plan";
import { MAX_ADS_PER_JOB } from "@/lib/bulk/schema";
import { structureSummary } from "@/lib/bulk/wizard";
import { Button } from "@/components/ui/button";
import { recarregarPixels } from "../actions";
import type { Draft, PixelOpt, StepProps } from "../types";
import { Agendamento } from "./agendamento";
import { NomenclaturaModal } from "./nomenclatura";
import { PublicoSections } from "./publico";
import { field, Field, GerarButton, InfoTip, num, RadioCard, Section, Segmented, Switch } from "./ui";
import { Select } from "@/components/app/select";

const NIVEIS = [["AD", "Todos os criativos no mesmo conjunto"], ["ADSET", "Um conjunto por criativo"], ["CAMPAIGN", "Uma campanha por criativo"]] as const;
const EVENTOS = ["PURCHASE", "LEAD", "COMPLETE_REGISTRATION", "ADD_TO_CART", "INITIATE_CHECKOUT", "VIEW_CONTENT"];
const ATTR_PADRAO = { click: 7, view: 1, engagedView: 0 } as const;

export function Conjuntos(props: StepProps) {
  const { cfg, set, ui, lk } = props;
  const accounts = cfg.accounts ?? [];
  const ex = cfg.existingCampaign;
  const nivel = cfg.creativeLevel ?? "AD";
  const resumo = structureSummary(cfg, nivel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined);
  const first = accounts[0]?.adAccountId ?? "";
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const mode = ex?.budgetMode ?? budget.mode;
  const currencies = [...new Set(accounts.map((a) => lk.accounts.find((x) => x.id === a.adAccountId)?.currency).filter((c): c is string => !!c))];
  const precisaPixel = cfg.objective === "OUTCOME_SALES" || cfg.objective === "OUTCOME_LEADS";
  const vendas = cfg.objective === "OUTCOME_SALES";
  const valor = vendas && cfg.performanceGoal === "VALUE";
  const roas = cfg.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS";
  const teto = cfg.bidStrategy === "COST_CAP" || cfg.bidStrategy === "LOWEST_COST_WITH_BID_CAP";
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };

  // nome do conjunto
  const [nIdx, setNIdx] = useState(0);
  const [nom, setNom] = useState({ id: 0, open: false });
  const namingPresets = lk.presets.filter((p) => p.kind === "naming");
  const gerar = () => {
    const alvo = namingPresets[nIdx % Math.max(1, namingPresets.length)]?.data as { adset?: string } | undefined;
    set({ naming: { ...naming, adset: alvo?.adset ?? "Conjunto {conjunto_n}" } });
    setNIdx(nIdx + 1);
  };

  // pixels recarregados da Meta por conta (sobrepõem a lista vinda do servidor)
  const [pix, setPix] = useState<Record<string, PixelOpt[]>>({});
  const [pixMsg, setPixMsg] = useState<string | null>(null);
  const [pixBusy, setPixBusy] = useState(false);
  const pixelsOf = (id: string) => pix[id] ?? lk.pixels.filter((p) => p.adAccountId === id);
  const sincronizar = async () => {
    setPixBusy(true);
    const rs = await Promise.all(accounts.map(async (a) => [a.adAccountId, await recarregarPixels(a.adAccountId)] as const));
    setPixBusy(false);
    setPix((p) => ({ ...p, ...Object.fromEntries(rs.flatMap(([id, r]) => (r.ok ? [[id, r.pixels.map((x) => ({ adAccountId: id, ...x }))]] : []))) }));
    const erro = rs.find(([, r]) => !r.ok)?.[1];
    setPixMsg(erro && !erro.ok ? erro.error : "Pixels atualizados.");
  };
  const escolherPixel = (id: string, v: string) => set({ accounts: propagatePixel(accounts, (x) => pixelsOf(x).map((p) => p.fbPixelId), id, v || undefined) });
  const configurados = accounts.filter((a) => a.pixelId).length;

  const att = cfg.attribution ?? ATTR_PADRAO;
  const setAtt = (p: Partial<typeof ATTR_PADRAO> | Record<string, number>) => set({ attribution: { ...att, ...p } as Draft["attribution"] });

  return (
    <div className="space-y-3">
      {!first && <p className="rounded-lg border border-amber-500/50 p-3 text-sm">Selecione ao menos uma conta no passo Campanha para buscar locais e interesses.</p>}

      <Section title="Estrutura" icon={Layers}>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 px-3 py-2.5">
          <span className="flex items-center gap-1.5 text-[14px] font-medium">Mídias diferentes por conjunto<InfoTip text="Ligado: você agrupa os criativos e cada grupo vira um conjunto. Desligado: escolha abaixo como os criativos se distribuem." /></span>
          <Switch on={nivel === "GROUPS"} onChange={(v) => set({ creativeLevel: v ? "GROUPS" : "AD" })} label="Mídias diferentes por conjunto" />
        </div>
        {nivel !== "GROUPS" && (
          <Field label="Como distribuir os criativos">
            <Select className={`${field} w-full sm:w-80`} value={nivel} onChange={(e) => set({ creativeLevel: e.target.value as Draft["creativeLevel"] })}>
              {NIVEIS.filter(([v]) => !(ex && v === "CAMPAIGN")).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
        )}
        <div className="grid gap-2 sm:grid-cols-3">
          {ex ? null : nivel === "CAMPAIGN"
            ? <Qtd label="Campanhas por criativo" v={cfg.campaignsPerCreative} on={(v) => set({ campaignsPerCreative: v })} hint={resumo ? `= ${resumo.campaigns} ${resumo.campaigns === 1 ? "campanha" : "campanhas"}` : undefined} />
            : <Qtd label="Campanhas por conta" v={cfg.campaignCount} on={(v) => set({ campaignCount: v })} hint={resumo ? `= ${resumo.campaigns} ${resumo.campaigns === 1 ? "campanha" : "campanhas"}` : undefined} />}
          <Qtd label="Conjuntos por campanha" v={cfg.adSetsPerCampaign} on={(v) => set({ adSetsPerCampaign: v })} />
          <Qtd label="Anúncios por conjunto" v={cfg.adsPerCreative} on={(v) => set({ adsPerCreative: v })} hint="Cópias de cada criativo em cada conjunto." />
        </div>
        <p className="rounded-lg bg-muted/30 px-3 py-2 text-xs" aria-live="polite">{resumo ? resumo.line : "Complete contas, criativos e quantidades para ver o resumo."} <span className="text-[11px] text-muted-foreground">(limite de {MAX_ADS_PER_JOB} anúncios)</span></p>
      </Section>

      {ex?.budgetMode !== "CBO" && (
        <Section title="Orçamento" icon={Wallet} info="CBO: um orçamento para a campanha inteira, que a Meta distribui entre os conjuntos. ABO: o valor vale para cada conjunto. Diário gasta por dia; Total gasta até a data de término.">
          <div className="flex flex-wrap items-end gap-4">
            <Field label={`${mode === "CBO" ? "Orçamento da campanha" : "Orçamento por conjunto"} (${currencies.join("/") || "moeda da conta"}) *`} hint={currencies.length > 1 ? "Mesmo número em cada moeda, sem conversão." : "Na moeda de cada conta selecionada."}>
              <input type="number" min={0} step="0.01" className={`${field} w-44`} value={budget.amount || ""} onChange={(e) => set({ budget: { ...budget, amount: num(e.target.value) as number } })} />
            </Field>
            {!ex && (
              <Field label="Tipo de orçamento">
                <Select className={`${field} w-36`} value={budget.type} onChange={(e) => set({ budget: { ...budget, type: e.target.value as "daily" | "lifetime" } })}>
                  <option value="daily">Diário</option><option value="lifetime">Total</option>
                </Select>
              </Field>
            )}
          </div>
          {currencies.length > 1 && <p className="text-xs text-amber-500">Há contas em moedas diferentes ({currencies.join(", ")}): o mesmo número vale em cada moeda (ex.: 50 = R$ 50 e US$ 50), sem conversão.</p>}
        </Section>
      )}

      <Section title="Nome do conjunto" icon={Tag}>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Nome do conjunto" className={`${field} min-w-64 flex-1`} value={naming.adset} onChange={(e) => set({ naming: { ...naming, adset: e.target.value } })} />
          <GerarButton onClick={gerar}><Wand2 /> Gerar</GerarButton>
          <GerarButton onClick={() => setNom((n) => ({ id: n.id + 1, open: true }))}>Montar nome</GerarButton>
        </div>
        <NomenclaturaModal key={nom.id} open={nom.open} level="adset" cfg={cfg} lk={lk} onClose={() => setNom((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
      </Section>

      <Section title="Pixel de conversão" icon={Target} hint={precisaPixel ? "Vendas e Cadastros precisam de um pixel por conta." : "Pixel é opcional para este objetivo."}
        right={<Button type="button" size="sm" variant="outline" disabled={pixBusy || !accounts.length} onClick={() => void sincronizar()}><RefreshCw className={pixBusy ? "animate-spin" : ""} /> Sincronizar</Button>}>
        {pixMsg && <p role="status" className="text-xs text-muted-foreground">{pixMsg}</p>}
        {precisaPixel && (
          <>
            <div className="space-y-1.5">
              <span className="text-xs font-medium">Meta de desempenho</span>
              <div role="radiogroup" aria-label="Meta de desempenho" className="grid gap-2 sm:grid-cols-2">
                <RadioCard on={!valor} disabled={roas} onClick={() => set({ performanceGoal: "CONVERSIONS" })} title="Maximizar conversões" badge="Recomendado" text={roas ? "Indisponível com ROAS mínimo." : "Busca o maior número de conversões pelo orçamento."} />
                {vendas && <RadioCard on={valor} disabled={teto} onClick={() => set({ performanceGoal: "VALUE" })} title="Maximizar valor das conversões" text={teto ? "Indisponível com custo-alvo ou lance máximo; mude a estratégia no passo Campanha." : "Busca as compras de maior valor. Usa o evento Compra."} />}
              </div>
            </div>
            {!valor && (
              <Field label="Evento de conversão">
                <Select className={`${field} w-full sm:w-72`} value={cfg.conversionEvent ?? ""} onChange={(e) => set({ conversionEvent: e.target.value || undefined })}>
                  <option value="">Padrão do objetivo</option>
                  {EVENTOS.map((v) => <option key={v}>{v}</option>)}
                </Select>
              </Field>
            )}
          </>
        )}
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium">Pixel por conta</span>
          <span className="text-xs tabular-nums text-muted-foreground">{configurados}/{accounts.length} configurados</span>
        </div>
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta selecionada.</p>}
        <ul className="space-y-2">
          {accounts.map((a) => {
            const info = lk.accounts.find((x) => x.id === a.adAccountId);
            return (
              <li key={a.adAccountId} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 p-3 text-sm">
                <span className="w-56 min-w-0"><span className="block truncate font-medium">{info?.name ?? a.adAccountId}</span><span className="block text-[11px] text-muted-foreground">ID {info?.fbId?.replace(/^act_/, "") ?? "—"}</span></span>
                <Select aria-label={`Pixel de ${info?.name ?? a.adAccountId}`} className={`${field} min-w-56 flex-1`} value={a.pixelId ?? ""} onChange={(e) => escolherPixel(a.adAccountId, e.target.value)}>
                  <option value="">{precisaPixel ? "Selecione o pixel…" : "Nenhum"}</option>
                  {pixelsOf(a.adAccountId).map((p) => <option key={p.fbPixelId} value={p.fbPixelId}>{p.name}</option>)}
                </Select>
              </li>
            );
          })}
        </ul>
        {accounts.length > 1 && <p className="text-[11px] text-muted-foreground">Dica: ao escolher um pixel, as outras contas que têm o mesmo pixel ficam com ele pré-selecionado.</p>}
      </Section>

      {precisaPixel && (
        <Section title="Atribuição" icon={MousePointerClick} hint="Por quanto tempo uma ação conta como resultado do anúncio.">
          <Janela label="Clique" value={att.click} opts={[[1, "1 dia"], [7, "7 dias"]]} on={(v) => setAtt({ click: v })} />
          <Janela label="Visualização" value={att.view} opts={[[0, "Nenhuma"], [1, "1 dia"]]} on={(v) => setAtt({ view: v })} />
          <Janela label="Visualização engajada" value={att.engagedView} opts={[[0, "Nenhuma"], [1, "1 dia"]]} on={(v) => setAtt({ engagedView: v })} />
        </Section>
      )}

      <Agendamento cfg={cfg} set={set} />
      <PublicoSections {...props} />
    </div>
  );
}

const Qtd = ({ label, v, on, hint }: { label: string; v?: number; on: (v: number) => void; hint?: string }) => (
  <Field label={label} hint={hint}><input type="number" min={1} className={`${field} w-full`} value={v ?? ""} onChange={(e) => on(num(e.target.value) as number)} /></Field>
);

function Janela({ label, value, opts, on }: { label: string; value: number; opts: [number, string][]; on: (v: number) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-[14px] font-medium">{label}</span>
      <Segmented value={String(value)} onChange={(v) => on(Number(v))} options={opts.map(([v, l]) => ({ value: String(v), label: l }))} />
    </div>
  );
}
