"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { IconAlertCircle, IconPlus, IconRefresh, IconTrash } from "@/components/icons/tabler";
import { IconShieldCheck } from "@/components/icons/tabler-connections";
import { Button } from "@/components/ui/button";
import { parseAmount, RULE_TEMPLATES, RULE_PERIODS, type RuleTemplate, type RulePeriod, type RuleInput, type RuleSummary } from "@/lib/meta/ad-rules";
import { cn } from "@/lib/utils";
import { btn, fieldClass, labelClass, SettingsCard } from "../settings-card";
import { setRuleStatusAction, createRuleAction, deleteRuleAction, listRulesAction } from "./actions";

export type RuleAccount = { id: string; name: string; currency: string; canEdit: boolean };

type RuleList = Awaited<ReturnType<typeof listRulesAction>>;
type Form = { template: RuleTemplate; name: string; level: "AD" | "ADSET"; period: RulePeriod; cpaMax: string; spendMin: string; spendMax: string; percent: string; cap: string; activate: boolean };

const FORM0: Form = { template: "cpa_alto", name: RULE_TEMPLATES.cpa_alto, level: "AD", period: "LAST_7_DAYS", cpaMax: "", spendMin: "", spendMax: "", percent: "20", cap: "", activate: false };

function toRuleInput(f: Form): RuleInput {
  switch (f.template) {
    case "cpa_alto": return { modelo: f.template, nome: f.name, nivel: f.level, periodo: f.period, cpaMax: parseAmount(f.cpaMax), gastoMin: parseAmount(f.spendMin) };
    case "gasto_sem_resultado": return { modelo: f.template, nome: f.name, nivel: f.level, periodo: f.period, gastoMax: parseAmount(f.spendMax) };
    case "escalar_orcamento": return { modelo: f.template, nome: f.name, periodo: f.period, percentual: parseAmount(f.percent), teto: parseAmount(f.cap), cpaMax: parseAmount(f.cpaMax) };
    case "notificar_reprovados": return { modelo: f.template, nome: f.name };
  }
}

export function RulesView({ accounts: accounts }: { accounts: RuleAccount[] }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const account = accounts.find((c) => c.id === accountId);
  // per account: a late response for a previous account does not show up on the account chosen now
  const [lists, setLists] = useState<Record<string, RuleList>>({});
  const list = lists[accountId] ?? null;
  const [loading, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [f, setF] = useState<Form>(FORM0);
  const [deleting, setDeleting] = useState<RuleSummary | null>(null);

  const load = useCallback(() => {
    if (!accountId) return;
    start(async () => {
      const r = await listRulesAction(accountId).catch((): RuleList => ({ ok: false, error: "Falha ao carregar as regras." }));
      setLists((m) => ({ ...m, [accountId]: r }));
    });
  }, [accountId]);
  useEffect(() => { load(); }, [load]);

  async function run(key: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>, successMessage: string) {
    setBusy(key);
    const r = await action().catch(() => ({ ok: false as const, error: "Falha ao falar com o servidor." }));
    setBusy(null);
    if (!r.ok) return void toast.error(r.error);
    toast.success(successMessage);
    load();
  }

  const setField = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const changeTemplate = (m: RuleTemplate) => setF((x) => ({ ...x, template: m, name: x.name === RULE_TEMPLATES[x.template] ? RULE_TEMPLATES[m] : x.name }));

  if (!accounts.length) {
    return <SettingsCard icon={IconShieldCheck} title="Regras automáticas"><p className="text-sm text-muted-foreground">Nenhuma conta de anúncio conectada para você.</p></SettingsCard>;
  }

  const rules = list?.ok ? list.rules : [];
  const currency = account?.currency ?? "BRL";
  const amountField = (k: "cpaMax" | "spendMin" | "spendMax" | "cap", label: string) => (
    <div className="grid gap-2">
      <label htmlFor={k} className={labelClass}>{label} ({currency})</label>
      <input id={k} inputMode="decimal" value={f[k]} onChange={(e) => setField(k, e.target.value)} className={fieldClass} />
    </div>
  );

  return (
    <>
      <SettingsCard icon={IconShieldCheck} title="Regras automáticas"
        text="Regras oficiais da Meta (Gerenciador de Anúncios › Regras automatizadas): ficam na conta de anúncio e a própria Meta as avalia e executa.">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid min-w-64 flex-1 gap-2">
            <label htmlFor="conta" className={labelClass}>Conta de anúncio</label>
            <Select id="conta" value={accountId} onChange={(e) => setAccountId(e.target.value)} className={fieldClass}>
              {accounts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <Button variant="outline" className={btn} disabled={loading} onClick={load}>
            <IconRefresh className={cn("size-4", loading && "animate-spin")} /> Atualizar
          </Button>
        </div>

        {!list ? (
          <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-muted/40" />)}</div>
        ) : !list.ok ? (
          <p role="alert" className="py-6 text-center text-sm text-destructive">{list.error}</p>
        ) : !rules.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma regra nesta conta.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr><th className="h-10 px-2 font-medium">Regra</th><th className="px-2 font-medium">Condições</th><th className="px-2 font-medium">Ação</th><th className="px-2 font-medium">Frequência</th><th className="px-2 font-medium">Status</th><th className="w-10" /></tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id} className="border-b border-border/50 last:border-0">
                    <td className="px-2 py-2 font-medium">{r.name}</td>
                    <td className="px-2 py-2 text-muted-foreground">{r.conditions}</td>
                    <td className="px-2 py-2">{r.action}</td>
                    <td className="px-2 py-2 text-muted-foreground">{r.frequency}</td>
                    <td className="px-2 py-2">
                      {account?.canEdit && (r.status === "ENABLED" || r.status === "DISABLED") ? (
                        <Button variant="outline" size="sm" disabled={busy === r.id} title={r.active ? "Desativar" : "Ativar"}
                          onClick={() => void run(r.id, () => setRuleStatusAction(accountId, r.id, !r.active), r.active ? "Regra desativada" : "Regra ativada")}>
                          {r.active ? "Ativa" : "Desativada"}
                        </Button>
                      ) : (
                        <span className="text-muted-foreground">{r.active ? "Ativa" : r.status === "HAS_ISSUES" ? "Com problemas" : "Desativada"}</span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {account?.canEdit && (
                        <Button variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" aria-label={`Excluir ${r.name}`} title="Excluir" disabled={busy === r.id} onClick={() => setDeleting(r)}>
                          <IconTrash className="size-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SettingsCard>

      {account?.canEdit && (
        <SettingsCard icon={IconPlus} title="Nova regra a partir de um modelo"
          text="A regra é criada na Meta e aparece também no Gerenciador de Anúncios. Valores na moeda da conta.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2 sm:col-span-2">
              <label htmlFor="modelo" className={labelClass}>Modelo</label>
              <Select id="modelo" value={f.template} onChange={(e) => changeTemplate(e.target.value as RuleTemplate)} className={fieldClass}>
                {(Object.keys(RULE_TEMPLATES) as RuleTemplate[]).map((m) => <option key={m} value={m}>{RULE_TEMPLATES[m]}</option>)}
              </Select>
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <label htmlFor="nome" className={labelClass}>Nome da regra</label>
              <input id="nome" value={f.name} maxLength={100} onChange={(e) => setField("name", e.target.value)} className={fieldClass} />
            </div>
            {(f.template === "cpa_alto" || f.template === "gasto_sem_resultado") && (
              <div className="grid gap-2">
                <label htmlFor="nivel" className={labelClass}>Aplicar em</label>
                <Select id="nivel" value={f.level} onChange={(e) => setField("level", e.target.value as Form["level"])} className={fieldClass}>
                  <option value="AD">Anúncios</option>
                  <option value="ADSET">Conjuntos de anúncios</option>
                </Select>
              </div>
            )}
            {f.template !== "notificar_reprovados" && (
              <div className="grid gap-2">
                <label htmlFor="periodo" className={labelClass}>Período analisado</label>
                <Select id="periodo" value={f.period} onChange={(e) => setField("period", e.target.value as RulePeriod)} className={fieldClass}>
                  {(Object.keys(RULE_PERIODS) as RulePeriod[]).map((p) => <option key={p} value={p}>{RULE_PERIODS[p]}</option>)}
                </Select>
              </div>
            )}
            {f.template === "cpa_alto" && <>{amountField("cpaMax", "Pausar se o custo por resultado passar de")}{amountField("spendMin", "Depois de gastar pelo menos")}</>}
            {f.template === "gasto_sem_resultado" && amountField("spendMax", "Pausar se gastar mais de (sem resultado)")}
            {f.template === "escalar_orcamento" && (
              <>
                {amountField("cpaMax", "Se o custo por resultado estiver abaixo de")}
                <div className="grid gap-2">
                  <label htmlFor="percentual" className={labelClass}>Aumentar o orçamento em (%)</label>
                  <input id="percentual" inputMode="numeric" value={f.percent} onChange={(e) => setField("percent", e.target.value)} className={fieldClass} />
                </div>
                {amountField("cap", "Até o teto de orçamento")}
                <p className="text-xs text-muted-foreground sm:col-span-2">No máximo um aumento por dia, em conjuntos com orçamento próprio (sem orçamento de campanha).</p>
              </>
            )}
            {f.template === "notificar_reprovados" && (
              <p className="text-sm text-muted-foreground sm:col-span-2">A Meta avisa uma vez por dia (notificação do Facebook) sobre anúncios reprovados da conta. Nada é reenviado nem trocado.</p>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.activate} onChange={(e) => setField("activate", e.target.checked)} className="size-4 accent-primary" />
            Ativar a regra agora (se desmarcado, ela é criada desativada para revisão)
          </label>
          <div className="flex justify-end">
            <Button className={btn} disabled={busy === "criar"}
              onClick={() => void run("criar", () => createRuleAction({ accountId, activate: f.activate, rule: toRuleInput(f) }), "Regra criada na Meta")}>
              <IconPlus className="size-4" /> Criar regra
            </Button>
          </div>
        </SettingsCard>
      )}

      <SettingsCard icon={IconAlertCircle} title="Anúncios reprovados"
        text="O AdsForge não reenvia nem troca criativos reprovados. Use a regra de notificação para ser avisado e corrija manualmente: o anúncio corrigido nasce pausado e passa pela revisão normal da Meta.">
        {account && <Link href={`/contas/${account.id}/rejeitados`} className="text-sm font-medium text-primary hover:underline">Abrir os anúncios reprovados de {account.name}</Link>}
      </SettingsCard>

      <Modal bare alertDialog open={!!deleting} onClose={() => setDeleting(null)} title={`Excluir ${deleting?.name ?? "regra"}?`} className="sm:max-w-lg"
        finishLabel="Excluir regra" finishVariant="destructive" busy={!!deleting && busy === deleting.id}
        onFinish={() => { const r = deleting; if (r) void run(r.id, () => deleteRuleAction(accountId, r.id), "Regra excluída").then(() => setDeleting(null)); }}>
        <p className="text-sm text-muted-foreground">A regra sai da conta na Meta. Não dá para desfazer.</p>
      </Modal>
    </>
  );
}
