"use client";
import { ArrowDown, ArrowUp, CircleDot, Eye, LayoutGrid, MousePointerClick, PlayCircle, RefreshCw, Target } from "lucide-react";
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
import { field, Field, InfoTip, InlineGerar, num, Section, Switch } from "./ui";
import { Box, Lbl, Pick, Selo } from "./c3";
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

  // nome do conjunto: "Gerar" abre o montador de nomes (presets e variáveis), como no passo Campanha
  const [nom, setNom] = useState({ id: 0, open: false });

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

      <Section title="Configuração da Estrutura">
        <Box className="py-2.5">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-[13px] font-medium"><LayoutGrid className="size-3.5 text-primary" />Mídias diferentes por conjunto<InfoTip text="Ligado: você numera os criativos e cada número vira um conjunto. Desligado: escolha como os criativos se distribuem." /></span>
            <Switch on={nivel === "GROUPS"} onChange={(v) => set({ creativeLevel: v ? "GROUPS" : "AD" })} label="Mídias diferentes por conjunto" />
          </div>
          {nivel === "GROUPS" ? <Grupos {...props} /> : (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5">
              <span className="text-xs font-medium">Como distribuir os criativos</span>
              <Select aria-label="Como distribuir os criativos" className={`${field} h-8 w-[300px] text-[13px]`} value={nivel} onChange={(e) => set({ creativeLevel: e.target.value as Draft["creativeLevel"] })}>
                {NIVEIS.filter(([v]) => !(ex && v === "CAMPAIGN")).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </div>
          )}
        </Box>
        <div className="grid gap-3 sm:grid-cols-3">
          {ex ? null : nivel === "CAMPAIGN"
            ? <Qtd label="Campanhas/Criativo" v={cfg.campaignsPerCreative} on={(v) => set({ campaignsPerCreative: v })} hint={resumo ? `= ${resumo.campaigns} ${resumo.campaigns === 1 ? "camp." : "camps."}` : undefined} />
            : <Qtd label="Campanhas/Conta" v={cfg.campaignCount} on={(v) => set({ campaignCount: v })} hint={resumo ? `= ${resumo.campaigns} ${resumo.campaigns === 1 ? "camp." : "camps."}` : undefined} />}
          <Qtd label="Conjuntos/Campanha" v={cfg.adSetsPerCampaign} on={(v) => set({ adSetsPerCampaign: v })} />
          <Qtd label="Anúncios/Conjunto" v={cfg.adsPerCreative} on={(v) => set({ adsPerCreative: v })} />
        </div>
        {resumo && resumo.ads > MAX_ADS_PER_JOB && <p role="alert" className="text-xs text-destructive">Este lote teria {resumo.ads} anúncios; o limite por envio é {MAX_ADS_PER_JOB}.</p>}
      </Section>

      {ex?.budgetMode !== "CBO" && (
        <Section title="Orçamento">
          <div className="flex flex-wrap items-end gap-3">
            <Field label={`${mode === "CBO" ? "Orçamento da Campanha" : "Orçamento por Conjunto"} (${currencies.join("/") || "moeda da conta"}) *`}>
              <input type="number" min={0} step="0.01" placeholder="Mín: 1" className={`${field} w-40`} value={budget.amount || ""} onChange={(e) => set({ budget: { ...budget, amount: num(e.target.value) as number } })} />
            </Field>
            {!ex && (
              <Select aria-label="Tipo de orçamento" className={`${field} w-[110px]`} value={budget.type} onChange={(e) => set({ budget: { ...budget, type: e.target.value as "daily" | "lifetime" } })}>
                <option value="daily">Diário</option><option value="lifetime">Total</option>
              </Select>
            )}
          </div>
          {currencies.length > 1 && <p className="text-xs text-amber-500">Há contas em moedas diferentes ({currencies.join(", ")}): o mesmo número vale em cada moeda (ex.: 50 = R$ 50 e US$ 50), sem conversão.</p>}
        </Section>
      )}

      <Section title="Nome do Conjunto" info="Modelo do nome de cada conjunto; aceita variáveis como {conjunto_n}. Gerar abre o montador de nomes.">
        <div className="relative">
          <input aria-label="Nome do conjunto" placeholder="Digite aqui" className={`${field} w-full pr-24 font-mono`} value={naming.adset} onChange={(e) => set({ naming: { ...naming, adset: e.target.value } })} />
          <InlineGerar title="Montar nome com variáveis" onClick={() => setNom((n) => ({ id: n.id + 1, open: true }))} />
        </div>
        <NomenclaturaModal key={nom.id} open={nom.open} level="adset" cfg={cfg} lk={lk} onClose={() => setNom((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
      </Section>

      <Section title="Pixel de Conversão" icon={Target} hint={precisaPixel ? undefined : "Pixel é opcional para este objetivo."}
        right={<Button type="button" size="sm" variant="outline" disabled={pixBusy || !accounts.length} onClick={() => void sincronizar()}><RefreshCw className={pixBusy ? "animate-spin" : ""} /> Sincronizar</Button>}>
        {pixMsg && <p role="status" className="text-xs text-muted-foreground">{pixMsg}</p>}
        {precisaPixel && (
          <>
            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium"><CircleDot className="size-3.5 text-primary" />Meta de Performance<InfoTip text="O que a Meta otimiza: mais conversões ou compras de maior valor." /></span>
              <div role="radiogroup" aria-label="Meta de Performance" className="space-y-2">
                <Pick on={!valor} disabled={roas} hint={roas ? "Indisponível com ROAS mínimo." : undefined} onClick={() => set({ performanceGoal: "CONVERSIONS" })} title="Maximizar Conversões" badge="Recomendado" />
                {vendas && <Pick on={valor} disabled={teto} hint={teto ? "Indisponível com custo-alvo ou lance máximo; mude a estratégia no passo Campanha." : undefined} onClick={() => set({ performanceGoal: "VALUE" })} title="Maximizar Valor das Conversões" />}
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
          <span className="flex items-center gap-1.5 text-xs font-medium">Pixel por Conta<InfoTip text="Escolha o pixel de cada conta. Ao escolher um, as outras contas que têm o mesmo pixel ficam com ele pré-selecionado." /></span>
          <span className="text-xs tabular-nums text-muted-foreground">{configurados}/{accounts.length} configurados</span>
        </div>
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta selecionada.</p>}
        <ul className="space-y-2">
          {accounts.map((a) => {
            const info = lk.accounts.find((x) => x.id === a.adAccountId);
            return (
              <li key={a.adAccountId} className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <div><span className="block truncate text-[13px] font-semibold">{info?.name ?? a.adAccountId}</span><span className="block text-[11px] text-muted-foreground">ID {info?.fbId?.replace(/^act_/, "") ?? "—"}</span></div>
                <Select aria-label={`Pixel de ${info?.name ?? a.adAccountId}`} className={`${field} w-full`} value={a.pixelId ?? ""} onChange={(e) => escolherPixel(a.adAccountId, e.target.value)}>
                  <option value="">{precisaPixel ? "Selecione (obrigatório)" : "Nenhum"}</option>
                  {pixelsOf(a.adAccountId).map((p) => <option key={p.fbPixelId} value={p.fbPixelId}>{p.name}</option>)}
                </Select>
              </li>
            );
          })}
        </ul>
      </Section>

      {precisaPixel && (
        <Section title="Configurações de Atribuição" icon={MousePointerClick} info="Por quanto tempo uma ação conta como resultado do anúncio."
          right={<Selo>{valor ? "Maximizar Valor" : "Maximizar Conversões"}</Selo>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Janela icon={MousePointerClick} label="Click-through" value={att.click} opts={[[1, "1 dia"], [7, "7 dias"]]} on={(v) => setAtt({ click: v })} />
            <Janela icon={Eye} label="View-through" value={att.view} opts={[[0, "Nenhum"], [1, "1 dia"]]} on={(v) => setAtt({ view: v })} />
            <Janela icon={PlayCircle} label="Engaged-view" value={att.engagedView} opts={[[0, "Nenhum"], [1, "1 dia"]]} on={(v) => setAtt({ engagedView: v })} />
          </div>
        </Section>
      )}

      <Agendamento cfg={cfg} set={set} />
      <PublicoSections {...props} />
    </div>
  );
}

const Qtd = ({ label, v, on, hint }: { label: string; v?: number; on: (v: number) => void; hint?: string }) => (
  <div><Lbl>{label}</Lbl><input type="number" min={1} aria-label={label} className={`${field} w-full`} value={v ?? ""} onChange={(e) => on(num(e.target.value) as number)} />{hint && <span className="mt-0.5 block text-[10px] text-muted-foreground">{hint}</span>}</div>
);

function Janela({ icon: Icon, label, value, opts, on }: { icon: typeof Eye; label: string; value: number; opts: [number, string][]; on: (v: number) => void }) {
  return (
    <Box className="space-y-1.5">
      <span className="flex items-center gap-1.5 text-xs font-medium"><Icon className="size-3.5 text-primary" />{label}</span>
      <Select aria-label={label} className={`${field} w-full`} value={value} onChange={(e) => on(Number(e.target.value))}>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </Box>
  );
}

// "Mídias diferentes por conjunto": cada número de conjunto recebe os criativos marcados com ele; a ordem vale para os nomes
function Grupos({ cfg, set, ui, setUI, lk }: StepProps) {
  const sel = cfg.creatives ?? [];
  const byId = new Map(lk.media.map((m) => [m.id, m]));
  const move = (i: number, d: number) => { const next = [...sel]; [next[i], next[i + d]] = [next[i + d], next[i]]; set({ creatives: next }); };
  if (!sel.length) return <p className="mt-2.5 border-t border-white/8 pt-2.5 text-xs text-muted-foreground">Selecione criativos no passo 1 para distribuir entre os conjuntos.</p>;
  return (
    <div className="mt-2.5 space-y-1.5 border-t border-white/8 pt-2.5">
      <p className="text-[11px] text-muted-foreground">Criativos com o mesmo número vão juntos no mesmo conjunto.</p>
      <ol className="space-y-1.5">
        {sel.map((id, i) => (
          <li key={id} className="flex items-center gap-2 text-[13px]">
            <span className="w-5 text-right tabular-nums text-muted-foreground">{i + 1}.</span>
            <span className="min-w-0 flex-1 truncate">{byId.get(id)?.name ?? id}</span>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Conjunto
              <input type="number" min={1} max={50} value={ui.groupOf[id] ?? 1} onChange={(e) => setUI({ groupOf: { ...ui.groupOf, [id]: Math.max(1, Math.round(Number(e.target.value) || 1)) } })} className={`${field} h-8 w-16 text-foreground`} />
            </label>
            <Button type="button" size="icon-xs" variant="outline" aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
            <Button type="button" size="icon-xs" variant="outline" aria-label="Descer" disabled={i === sel.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
          </li>
        ))}
      </ol>
    </div>
  );
}
