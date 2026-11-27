"use client";
import { Check, ChevronRight, Coins, Eye, Heart, Layers, Megaphone, MousePointerClick, RefreshCw, ShoppingBag, ShoppingCart, Smartphone, Target, UserPlus, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import { SPECIAL_CATEGORIES } from "@/lib/bulk/schema";
import { MAX_NAME_BYTES, renderName } from "@/lib/naming";
import { bidOptions, coerceBid, currencySymbol } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import { listExistingCampaigns, sincronizarContas, type ExistingCampaign } from "../actions";
import type { StepProps } from "../types";
import { AccountPicker } from "./account-picker";
import { NomenclaturaModal, previewVars, type Level } from "./nomenclatura";
import { Eyebrow, field, InfoTip, num, Switch } from "./ui";
import { Select } from "@/components/app/select";

const OBJETIVOS = [
  ["OUTCOME_SALES", "Vendas", ShoppingCart],
  ["OUTCOME_TRAFFIC", "Tráfego", MousePointerClick],
  ["OUTCOME_AWARENESS", "Reconhecimento", Megaphone],
  ["OUTCOME_LEADS", "Cadastros", UserPlus],
] as const;
const OBJ_SOON = [["Engajamento", Heart], ["Promoção de app", Smartphone]] as const;
type Obj = (typeof OBJETIVOS)[number][0];
const CATEGORIAS: [string, string][] = [["", "Nenhuma"], ["FINANCIAL_PRODUCTS_SERVICES", "Produtos e serviços financeiros"], ["EMPLOYMENT", "Emprego"], ["HOUSING", "Moradia"], ["ISSUES_ELECTIONS_POLITICS", "Questões sociais, eleições ou política"], ["ONLINE_GAMBLING_AND_GAMING", "Jogos de azar online"]]
const PAISES = ["BR", "US", "PT", "AR", "MX", "CO", "CL", "ES"];
// rótulos curtos da referência; as descrições viram dica (i)
const BID_UI: Record<string, [string, string]> = {
  LOWEST_COST_WITHOUT_CAP: ["Volume mais alto", "A Meta busca o maior volume pelo orçamento."],
  COST_CAP: ["Meta de custo por resultado", "Mantém o custo médio perto do valor informado."],
  LOWEST_COST_WITH_BID_CAP: ["Limite de lance (bid cap)", "Nunca dá lances acima do valor informado."],
  LOWEST_COST_WITH_MIN_ROAS: ["Meta de ROAS", "Só entrega se o retorno ficar acima da meta."],
};
// cartão-rádio da referência: bolinha à esquerda, ícone opcional e título
function OptCard({ on, onClick, icon: Icon, title, hint, disabled, tall }: { on: boolean; onClick: () => void; icon?: LucideIcon; title: string; hint?: string; disabled?: boolean; tall?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={on} aria-label={title} title={hint} disabled={disabled} onClick={onClick} className={cn("flex w-full gap-2.5 rounded-[10px] border px-3 text-left text-[14px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50", tall ? "h-[72px] items-start py-3" : "h-[46px] items-center", on ? "border-primary bg-primary/10" : "border-white/13 bg-white/[0.02] hover:bg-white/[0.05]")}>
      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border", tall && "mt-0.5", on ? "border-primary" : "border-white/30")}>{on && <span className="size-2 rounded-full bg-primary" />}</span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">{Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}<span className="leading-snug">{title}</span></span>
    </button>
  );
}
const bytes = (s: string) => new TextEncoder().encode(s).length;

export function Campanha({ cfg, set, setUI, ui, lk }: StepProps) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const accounts = cfg.accounts ?? [];
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const sym = currencySymbol(lk.accounts.find((a) => a.id === accounts[0]?.adAccountId)?.currency);
  const nivel = cfg.creativeLevel ?? "AD";
  const objective: Obj = cfg.objective ?? "OUTCOME_SALES";
  const bid = coerceBid(objective, cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP");
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  const [nom, setNom] = useState<{ level: Level; id: number; open: boolean }>({ level: "campaign", id: 0, open: false });
  const openNom = (level: Level) => setNom((n) => ({ level, id: n.id + 1, open: true }));
  const ex = cfg.existingCampaign;
  const exOn = !!ex || !!ui.existingOn;
  const mode = ex?.budgetMode ?? budget.mode;
  const multi = accounts.length > 1;
  const ativar = cfg.activateOnPublish ?? false;
  const cats = cfg.specialAdCategories ?? [];

  // página/Instagram/pixel padrão da conta (o usuário ajusta no passo Conjuntos)
  const mk = (id: string) => {
    const a = lk.accounts.find((x) => x.id === id)!;
    const page = lk.pages.find((p) => p.connectionId === a.connectionId);
    const px = lk.pixels.find((p) => p.adAccountId === id);
    return { adAccountId: id, pageId: page?.fbPageId ?? "", ...(page?.igId ? { instagramId: page.igId } : {}), ...(px ? { pixelId: px.fbPixelId } : {}) };
  };
  // campanha existente só vale com exatamente 1 conta: qualquer outra seleção a descarta
  const setAccounts = (list: typeof accounts) => {
    if (list.length !== 1 && exOn) { set({ accounts: list, existingCampaign: undefined }); setUI({ existingOn: false }); }
    else set({ accounts: list, ...(ex ? { existingCampaign: undefined } : {}) }); // trocar a conta invalida a campanha escolhida
  };
  const setObjective = (o: Obj) => set({ objective: o, bidStrategy: coerceBid(o, bid) });
  const exemplo = renderName(naming.campaign, previewVars(cfg, lk, "campaign", naming.seqStart ?? "1", naming.custom ?? {})).name;

  async function sincronizar() {
    setSyncing(true);
    const ids = accounts.length ? accounts.map((a) => a.adAccountId) : lk.accounts.filter((a) => !a.block).map((a) => a.id);
    const r = await sincronizarContas(ids);
    setSyncing(false);
    setSyncMsg(r.ok ? { ok: true, text: "Contas sincronizadas." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }
  const toggleExisting = (on: boolean) => {
    setUI({ existingOn: on });
    if (!on) set({ existingCampaign: undefined });
    else if (nivel === "CAMPAIGN") set({ creativeLevel: "AD" });
  };

  return (
    <>
      <section className="space-y-3 rounded-[14px] border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[16px] font-semibold">Configurações da Campanha</h2>
          <ObjectivePicker value={objective} onChange={setObjective} disabled={!!ex} />
        </div>

        <div className="space-y-2">
          <Eyebrow>Identificação</Eyebrow>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Contas de Anúncio <span className="text-destructive">*</span></span>
            <Button type="button" size="sm" variant="outline" className="h-7 w-[102px] text-xs" disabled={syncing} onClick={() => void sincronizar()}><RefreshCw className={syncing ? "animate-spin" : ""} /> Sincronizar</Button>
          </div>
          {syncMsg && <p role={syncMsg.ok ? "status" : "alert"} className={`text-xs ${syncMsg.ok ? "text-muted-foreground" : "text-destructive"}`}>{syncMsg.text}</p>}
          <AccountPicker
            accounts={lk.accounts}
            selected={accounts.map((a) => a.adAccountId)}
            onChange={(ids) => setAccounts(ids.map((id) => accounts.find((a) => a.adAccountId === id) ?? mk(id)))}
          />

          {accounts.length > 0 && <div className="space-y-3 rounded-lg border border-white/10 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="flex items-center gap-1.5 text-[14px] font-medium">Adicionar a uma campanha existente<InfoTip text="Cria só os conjuntos e anúncios, dentro de uma campanha que já existe na Meta." /></span>
                {multi && <p className="text-xs text-muted-foreground">Disponível só com uma conta de anúncio selecionada.</p>}
              </div>
              <Switch on={exOn} onChange={toggleExisting} label="Adicionar a uma campanha existente" disabled={multi} />
            </div>
            {exOn && accounts.length === 1 && (
              <ExistingPicker key={accounts[0].adAccountId} accountId={accounts[0].adAccountId} chosen={ex?.id}
                onPick={(c) => {
                  const o = OBJETIVOS.find((x) => x[0] === c.objective)?.[0];
                  if (!o) return;
                  set({ existingCampaign: { id: c.id, name: c.name, budgetMode: c.budgetMode, bidStrategy: c.budgetMode === "CBO" ? c.bidStrategy : undefined, lifetime: c.lifetime }, objective: o, bidStrategy: coerceBid(o, c.budgetMode === "CBO" && c.bidStrategy && bidOptions(o).includes(c.bidStrategy as typeof bid) ? (c.bidStrategy as typeof bid) : bid), budget: { ...budget, mode: c.budgetMode } });
                }} />
            )}
          </div>}
        </div>

        {!ex && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Nome da Campanha <span className="text-destructive">*</span></span>
              <span className={cn("text-[10px] tabular-nums", bytes(exemplo) >= MAX_NAME_BYTES ? "text-amber-500" : "text-muted-foreground")}>{bytes(exemplo)}/{MAX_NAME_BYTES}</span>
            </div>
            <div className="relative">
              <input aria-label="Nome da campanha" placeholder="Digite o nome da campanha..." className={`${field} w-full pr-20 font-mono`} value={naming.campaign} onChange={(e) => set({ naming: { ...naming, campaign: e.target.value } })} />
              <button type="button" onClick={() => openNom("campaign")} title="Montar nome com variáveis" className="absolute right-1.5 top-1/2 inline-flex h-6 w-[67px] -translate-y-1/2 items-center justify-center rounded-full border border-violet-500/70 bg-violet-500/10 text-[10px] font-medium text-violet-200 transition-colors hover:bg-violet-500/20 hover:text-white">Gerar</button>
            </div>
            <p className="flex flex-wrap items-center gap-1 text-[11px]" aria-label="Variáveis do nome">
              {naming.campaign.split(/(\{\w+(?::[^{}]*)?\})/).map((p, i) => (/^\{\w+(?::[^{}]*)?\}$/.test(p) ? <code key={i} className="rounded bg-primary/15 px-1.5 py-0.5 text-primary">{p.slice(1, -1)}</code> : p ? <span key={i} className="text-muted-foreground">{p}</span> : null))}
            </p>
            <p className="text-[11px] text-muted-foreground">Prévia: <span className="text-foreground">{exemplo}</span></p>
          </div>
        )}

        <div className="space-y-2">
          <Eyebrow>Tipo de campanha <InfoTip text="CBO: a Meta distribui um orçamento único entre os conjuntos da campanha. ABO: cada conjunto tem o próprio orçamento. O valor é definido no passo Conjuntos." /></Eyebrow>
          <div role="radiogroup" aria-label="Tipo de campanha" className="grid grid-cols-3 gap-2">
            <OptCard tall on={mode === "CBO"} disabled={!!ex} onClick={() => set({ budget: { ...budget, mode: "CBO" } })} icon={Coins} title="CBO (Orçamento de Campanha)" />
            <OptCard tall on={mode === "ABO"} disabled={!!ex} onClick={() => set({ budget: { ...budget, mode: "ABO" } })} icon={Layers} title="ABO (Orçamento por Conjunto)" />
            <OptCard tall on={false} disabled onClick={() => {}} icon={ShoppingBag} title="Catálogo" hint="Em breve" />
          </div>
          {ex && <p className="text-xs text-muted-foreground">Tipo definido pela campanha existente ({ex.budgetMode}).</p>}
        </div>

        <div className="space-y-2">
          <span className="flex items-center gap-1.5 text-xs font-medium"><Target className="size-3.5 text-primary" />Estratégia de Lance <InfoTip text="Como a Meta gasta o orçamento nos leilões. Volume mais alto busca o maior volume; as demais limitam custo, lance ou retorno e pedem um valor." /></span>
          <div role="radiogroup" aria-label="Estratégia de lance" className="grid grid-cols-2 gap-2">
            {bidOptions(objective).map((v) => <OptCard key={v} on={bid === v} disabled={!!ex?.bidStrategy && ex.bidStrategy !== v} hint={BID_UI[v][1]} title={BID_UI[v][0]} onClick={() => set({ bidStrategy: v, ...(v === "LOWEST_COST_WITH_MIN_ROAS" ? { performanceGoal: "VALUE" as const } : v === "COST_CAP" || v === "LOWEST_COST_WITH_BID_CAP" ? { performanceGoal: "CONVERSIONS" as const } : {}) })} />)}
          </div>
          {(bid === "COST_CAP" || bid === "LOWEST_COST_WITH_BID_CAP") && (
            <div className="space-y-1 rounded-[10px] border border-white/10 bg-white/[0.03] p-3">
              <span className="text-xs font-medium">{bid === "COST_CAP" ? "Custo-alvo por resultado" : "Valor do lance máximo"} <span className="text-destructive">*</span></span>
              <div className="flex items-center gap-2"><span className="text-[14px] text-muted-foreground">{sym}</span><input aria-label="Valor do lance" type="number" min={0} step="0.01" placeholder="100,00" className={`${field} w-40`} value={cfg.bidAmount ?? ""} onChange={(e) => set({ bidAmount: num(e.target.value) })} /></div>
              <p className="text-[11px] text-muted-foreground">{bid === "COST_CAP" ? "A Meta tenta manter o custo médio por resultado perto deste valor." : "A Meta nunca dá um lance acima deste valor em um leilão."} Vale na moeda de cada conta.</p>
            </div>
          )}
          {bid === "LOWEST_COST_WITH_MIN_ROAS" && (
            <div className="space-y-1 rounded-[10px] border border-white/10 bg-white/[0.03] p-3">
              <span className="text-xs font-medium">ROAS mínimo <span className="text-destructive">*</span></span>
              <div className="flex items-center gap-2"><input aria-label="ROAS mínimo" type="number" min={0} step="0.01" placeholder="2,50" className={`${field} w-40`} value={cfg.roasGoal ?? ""} onChange={(e) => set({ roasGoal: num(e.target.value) })} /><span className="text-[14px] text-muted-foreground">×</span></div>
              <p className="text-[11px] text-muted-foreground">Retorno mínimo sobre o gasto: 2,5 significa R$ 2,50 de venda para cada R$ 1 investido.</p>
            </div>
          )}
        </div>

        {!ex && (
          <div className="space-y-2">
            <Eyebrow>Categoria especial</Eyebrow>
            <div className="flex items-center gap-2"><Select aria-label="Categoria especial" className={cn(field, "h-[34px] min-w-0 flex-1")} value={cats[0] ?? ""} onChange={(e) => (SPECIAL_CATEGORIES as readonly string[]).includes(e.target.value) ? set({ specialAdCategories: [e.target.value as (typeof SPECIAL_CATEGORIES)[number]], specialAdCategoryCountry: cfg.specialAdCategoryCountry?.length ? cfg.specialAdCategoryCountry : ["BR"] }) : set({ specialAdCategories: [], specialAdCategoryCountry: undefined })}>
              {CATEGORIAS.map(([v, l]) => <option key={v} value={v}>{v ? l : "Declarar categoria se aplicável"}</option>)}
            </Select><InfoTip text="Obrigatória para anúncios de crédito, emprego, moradia, política ou jogos. A Meta aplica restrições de segmentação a essas categorias." /></div>
            {cats.length > 0 && (
              <div role="group" aria-label="Países da categoria especial" className="flex flex-wrap gap-2">
                {PAISES.map((p) => {
                  const on = cfg.specialAdCategoryCountry?.includes(p) ?? false;
                  return <button key={p} type="button" aria-pressed={on} onClick={() => set({ specialAdCategoryCountry: on ? (cfg.specialAdCategoryCountry ?? []).filter((x) => x !== p) : [...(cfg.specialAdCategoryCountry ?? []), p] })} className={cn("rounded-lg border px-2.5 py-1 text-xs", on ? "border-primary bg-primary/10 text-primary" : "border-white/10 text-muted-foreground")}>{p}</button>;
                })}
              </div>
            )}
          </div>
        )}

        <div className={cn("flex min-h-[58px] items-center gap-3 rounded-[10px] border px-3 py-2", ativar ? "border-destructive/50 bg-destructive/10" : "border-amber-500/40 bg-amber-500/10")}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-500"><Eye className="size-4" /></span>
          <div className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[14px] font-semibold text-amber-500">{ativar ? "Publicar ativas" : "Publicar pausadas"}<InfoTip text={ativar ? "As campanhas começam a gastar assim que forem criadas; vamos pedir uma confirmação antes de publicar." : "Tudo é criado pausado na Meta; você ativa quando quiser."} /></span>
            {ativar && <p className="text-xs text-muted-foreground">As campanhas começam a gastar assim que forem criadas; vamos pedir uma confirmação antes de publicar.</p>}
          </div>
          <Switch on={ativar} onChange={(v) => set({ activateOnPublish: v })} label="Publicar ativas" />
        </div>
      </section>
      <NomenclaturaModal key={nom.id} open={nom.open} level={nom.level} cfg={cfg} lk={lk} onClose={() => setNom((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
    </>
  );
}

// objetivo no canto do cartão: "Vendas ›" abre a lista em janela
function ObjectivePicker({ value, onChange, disabled }: { value: Obj; onChange: (v: Obj) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [, label, Cur] = OBJETIVOS.find((o) => o[0] === value)!;
  const row = "flex w-full items-center gap-3 rounded-[10px] border px-3 py-2.5 text-left text-[14px] transition-colors duration-150";
  return (
    <>
      <button type="button" aria-haspopup="dialog" disabled={disabled} title={disabled ? "Definido pela campanha existente" : "Objetivo"} onClick={() => setOpen(true)} className={`${field} flex items-center gap-1.5 hover:bg-white/[0.08] disabled:opacity-60`}>
        <Cur className="size-4 text-primary" /> {label} <ChevronRight className="size-3.5" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Objetivo da campanha" className="max-w-md" finishLabel="Concluir" onFinish={() => setOpen(false)}>
        <ul role="radiogroup" aria-label="Objetivo" className="space-y-2">
          {OBJETIVOS.map(([v, l, Icon]) => (
            <li key={v}>
              <button type="button" role="radio" aria-checked={v === value} onClick={() => { onChange(v); setOpen(false); }} className={cn(row, v === value ? "border-primary bg-primary/10" : "border-white/13 hover:bg-white/[0.05]")}>
                <Icon className="size-4 text-primary" /><span className="flex-1 font-medium">{l}</span>{v === value && <Check className="size-4 text-primary" />}
              </button>
            </li>
          ))}
          {OBJ_SOON.map(([l, Icon]) => (
            <li key={l}><button type="button" role="radio" aria-checked={false} disabled className={cn(row, "cursor-not-allowed border-white/10 opacity-50")}><Icon className="size-4" /><span className="flex-1">{l}</span><span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-muted-foreground">Em breve</span></button></li>
          ))}
        </ul>
      </Modal>
    </>
  );
}

// lista pesquisável das campanhas da conta, carregada no servidor (o token não sai de lá)
function ExistingPicker({ accountId, chosen, onPick }: { accountId: string; chosen?: string; onPick: (c: ExistingCampaign) => void }) {
  const [list, setList] = useState<ExistingCampaign[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    let vivo = true;
    void listExistingCampaigns(accountId).then((r) => { if (!vivo) return; if (r.ok) setList(r.campaigns); else setErr(r.error); });
    return () => { vivo = false; };
  }, [accountId]);
  if (err) return <p role="alert" className="text-xs text-destructive">{err}</p>;
  if (!list) return <p className="text-xs text-muted-foreground">Carregando campanhas…</p>;
  const shown = list.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) || c.id.includes(q));
  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar campanha por nome ou ID" aria-label="Buscar campanha" className={`${field} w-full`} />
      <ul role="radiogroup" aria-label="Campanhas existentes" className="max-h-52 divide-y divide-white/10 overflow-auto rounded-lg border border-white/10 text-sm">
        {shown.map((c) => {
          const ok = OBJETIVOS.some((o) => o[0] === c.objective);
          return (
            <li key={c.id}>
              <button type="button" role="radio" aria-checked={chosen === c.id} disabled={!ok} onClick={() => onPick(c)} className={cn("flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted/40 disabled:opacity-50", chosen === c.id && "bg-primary/10")}>
                <span className="min-w-0 truncate">{c.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{ok ? `${c.budgetMode} · ${c.status === "ACTIVE" ? "ativa" : "pausada"}` : "objetivo não suportado"}</span>
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-3 py-2 text-muted-foreground">Nenhuma campanha encontrada.</li>}
      </ul>
    </div>
  );
}
