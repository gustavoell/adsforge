"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { IconAlertCircle, IconPlus, IconRefresh, IconTrash } from "@/components/icons/tabler";
import { IconShieldCheck } from "@/components/icons/tabler-conexoes";
import { Button } from "@/components/ui/button";
import { lerValor, MODELOS, PERIODOS, type Modelo, type Periodo, type RegraInput, type RegraResumo } from "@/lib/meta/regras";
import { cn } from "@/lib/utils";
import { btn, fieldClass, rotulo, SettingsCard } from "../settings-card";
import { alterarStatusRegra, criarRegra, excluirRegra, listarRegras } from "./actions";

export type ContaRegras = { id: string; nome: string; moeda: string; podeEditar: boolean };

type Lista = Awaited<ReturnType<typeof listarRegras>>;
type Form = { modelo: Modelo; nome: string; nivel: "AD" | "ADSET"; periodo: Periodo; cpaMax: string; gastoMin: string; gastoMax: string; percentual: string; teto: string; ativar: boolean };

const FORM0: Form = { modelo: "cpa_alto", nome: MODELOS.cpa_alto, nivel: "AD", periodo: "LAST_7_DAYS", cpaMax: "", gastoMin: "", gastoMax: "", percentual: "20", teto: "", ativar: false };

function paraRegra(f: Form): RegraInput {
  switch (f.modelo) {
    case "cpa_alto": return { modelo: f.modelo, nome: f.nome, nivel: f.nivel, periodo: f.periodo, cpaMax: lerValor(f.cpaMax), gastoMin: lerValor(f.gastoMin) };
    case "gasto_sem_resultado": return { modelo: f.modelo, nome: f.nome, nivel: f.nivel, periodo: f.periodo, gastoMax: lerValor(f.gastoMax) };
    case "escalar_orcamento": return { modelo: f.modelo, nome: f.nome, periodo: f.periodo, percentual: lerValor(f.percentual), teto: lerValor(f.teto), cpaMax: lerValor(f.cpaMax) };
    case "notificar_reprovados": return { modelo: f.modelo, nome: f.nome };
  }
}

export function RegrasView({ contas }: { contas: ContaRegras[] }) {
  const [contaId, setContaId] = useState(contas[0]?.id ?? "");
  const conta = contas.find((c) => c.id === contaId);
  // por conta: a resposta de uma conta anterior que chegue atrasada não aparece na conta escolhida agora
  const [listas, setListas] = useState<Record<string, Lista>>({});
  const lista = listas[contaId] ?? null;
  const [carregando, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [f, setF] = useState<Form>(FORM0);
  const [excluir, setExcluir] = useState<RegraResumo | null>(null);

  const carregar = useCallback(() => {
    if (!contaId) return;
    start(async () => {
      const r = await listarRegras(contaId).catch((): Lista => ({ ok: false, error: "Falha ao carregar as regras." }));
      setListas((m) => ({ ...m, [contaId]: r }));
    });
  }, [contaId]);
  useEffect(() => { carregar(); }, [carregar]);

  async function rodar(chave: string, acao: () => Promise<{ ok: true } | { ok: false; error: string }>, sucesso: string) {
    setBusy(chave);
    const r = await acao().catch(() => ({ ok: false as const, error: "Falha ao falar com o servidor." }));
    setBusy(null);
    if (!r.ok) return void toast.error(r.error);
    toast.success(sucesso);
    carregar();
  }

  const mudar = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const trocarModelo = (m: Modelo) => setF((x) => ({ ...x, modelo: m, nome: x.nome === MODELOS[x.modelo] ? MODELOS[m] : x.nome }));

  if (!contas.length) {
    return <SettingsCard icon={IconShieldCheck} title="Regras automáticas"><p className="text-sm text-muted-foreground">Nenhuma conta de anúncio conectada para você.</p></SettingsCard>;
  }

  const regras = lista?.ok ? lista.regras : [];
  const moeda = conta?.moeda ?? "BRL";
  const campoValor = (k: "cpaMax" | "gastoMin" | "gastoMax" | "teto", label: string) => (
    <div className="grid gap-2">
      <label htmlFor={k} className={rotulo}>{label} ({moeda})</label>
      <input id={k} inputMode="decimal" value={f[k]} onChange={(e) => mudar(k, e.target.value)} className={fieldClass} />
    </div>
  );

  return (
    <>
      <SettingsCard icon={IconShieldCheck} title="Regras automáticas"
        text="Regras oficiais da Meta (Gerenciador de Anúncios › Regras automatizadas): ficam na conta de anúncio e a própria Meta as avalia e executa.">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid min-w-64 flex-1 gap-2">
            <label htmlFor="conta" className={rotulo}>Conta de anúncio</label>
            <Select id="conta" value={contaId} onChange={(e) => setContaId(e.target.value)} className={fieldClass}>
              {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </div>
          <Button variant="outline" className={btn} disabled={carregando} onClick={carregar}>
            <IconRefresh className={cn("size-4", carregando && "animate-spin")} /> Atualizar
          </Button>
        </div>

        {!lista ? (
          <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-muted/40" />)}</div>
        ) : !lista.ok ? (
          <p role="alert" className="py-6 text-center text-sm text-destructive">{lista.error}</p>
        ) : !regras.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma regra nesta conta.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr><th className="h-10 px-2 font-medium">Regra</th><th className="px-2 font-medium">Condições</th><th className="px-2 font-medium">Ação</th><th className="px-2 font-medium">Frequência</th><th className="px-2 font-medium">Status</th><th className="w-10" /></tr>
              </thead>
              <tbody>
                {regras.map((r) => (
                  <tr key={r.id} className="border-b border-border/50 last:border-0">
                    <td className="px-2 py-2 font-medium">{r.nome}</td>
                    <td className="px-2 py-2 text-muted-foreground">{r.condicoes}</td>
                    <td className="px-2 py-2">{r.acao}</td>
                    <td className="px-2 py-2 text-muted-foreground">{r.frequencia}</td>
                    <td className="px-2 py-2">
                      {conta?.podeEditar && (r.status === "ENABLED" || r.status === "DISABLED") ? (
                        <Button variant="outline" size="sm" disabled={busy === r.id} title={r.ativa ? "Desativar" : "Ativar"}
                          onClick={() => void rodar(r.id, () => alterarStatusRegra(contaId, r.id, !r.ativa), r.ativa ? "Regra desativada" : "Regra ativada")}>
                          {r.ativa ? "Ativa" : "Desativada"}
                        </Button>
                      ) : (
                        <span className="text-muted-foreground">{r.ativa ? "Ativa" : r.status === "HAS_ISSUES" ? "Com problemas" : "Desativada"}</span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {conta?.podeEditar && (
                        <Button variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" aria-label={`Excluir ${r.nome}`} title="Excluir" disabled={busy === r.id} onClick={() => setExcluir(r)}>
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

      {conta?.podeEditar && (
        <SettingsCard icon={IconPlus} title="Nova regra a partir de um modelo"
          text="A regra é criada na Meta e aparece também no Gerenciador de Anúncios. Valores na moeda da conta.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2 sm:col-span-2">
              <label htmlFor="modelo" className={rotulo}>Modelo</label>
              <Select id="modelo" value={f.modelo} onChange={(e) => trocarModelo(e.target.value as Modelo)} className={fieldClass}>
                {(Object.keys(MODELOS) as Modelo[]).map((m) => <option key={m} value={m}>{MODELOS[m]}</option>)}
              </Select>
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <label htmlFor="nome" className={rotulo}>Nome da regra</label>
              <input id="nome" value={f.nome} maxLength={100} onChange={(e) => mudar("nome", e.target.value)} className={fieldClass} />
            </div>
            {(f.modelo === "cpa_alto" || f.modelo === "gasto_sem_resultado") && (
              <div className="grid gap-2">
                <label htmlFor="nivel" className={rotulo}>Aplicar em</label>
                <Select id="nivel" value={f.nivel} onChange={(e) => mudar("nivel", e.target.value as Form["nivel"])} className={fieldClass}>
                  <option value="AD">Anúncios</option>
                  <option value="ADSET">Conjuntos de anúncios</option>
                </Select>
              </div>
            )}
            {f.modelo !== "notificar_reprovados" && (
              <div className="grid gap-2">
                <label htmlFor="periodo" className={rotulo}>Período analisado</label>
                <Select id="periodo" value={f.periodo} onChange={(e) => mudar("periodo", e.target.value as Periodo)} className={fieldClass}>
                  {(Object.keys(PERIODOS) as Periodo[]).map((p) => <option key={p} value={p}>{PERIODOS[p]}</option>)}
                </Select>
              </div>
            )}
            {f.modelo === "cpa_alto" && <>{campoValor("cpaMax", "Pausar se o custo por resultado passar de")}{campoValor("gastoMin", "Depois de gastar pelo menos")}</>}
            {f.modelo === "gasto_sem_resultado" && campoValor("gastoMax", "Pausar se gastar mais de (sem resultado)")}
            {f.modelo === "escalar_orcamento" && (
              <>
                {campoValor("cpaMax", "Se o custo por resultado estiver abaixo de")}
                <div className="grid gap-2">
                  <label htmlFor="percentual" className={rotulo}>Aumentar o orçamento em (%)</label>
                  <input id="percentual" inputMode="numeric" value={f.percentual} onChange={(e) => mudar("percentual", e.target.value)} className={fieldClass} />
                </div>
                {campoValor("teto", "Até o teto de orçamento")}
                <p className="text-xs text-muted-foreground sm:col-span-2">No máximo um aumento por dia, em conjuntos com orçamento próprio (sem orçamento de campanha).</p>
              </>
            )}
            {f.modelo === "notificar_reprovados" && (
              <p className="text-sm text-muted-foreground sm:col-span-2">A Meta avisa uma vez por dia (notificação do Facebook) sobre anúncios reprovados da conta. Nada é reenviado nem trocado.</p>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.ativar} onChange={(e) => mudar("ativar", e.target.checked)} className="size-4 accent-primary" />
            Ativar a regra agora (se desmarcado, ela é criada desativada para revisão)
          </label>
          <div className="flex justify-end">
            <Button className={btn} disabled={busy === "criar"}
              onClick={() => void rodar("criar", () => criarRegra({ accountId: contaId, ativar: f.ativar, regra: paraRegra(f) }), "Regra criada na Meta")}>
              <IconPlus className="size-4" /> Criar regra
            </Button>
          </div>
        </SettingsCard>
      )}

      <SettingsCard icon={IconAlertCircle} title="Anúncios reprovados"
        text="O AdsForge não reenvia nem troca criativos reprovados. Use a regra de notificação para ser avisado e corrija manualmente: o anúncio corrigido nasce pausado e passa pela revisão normal da Meta.">
        {conta && <Link href={`/contas/${conta.id}/rejeitados`} className="text-sm font-medium text-primary hover:underline">Abrir os anúncios reprovados de {conta.nome}</Link>}
      </SettingsCard>

      <Modal bare alerta open={!!excluir} onClose={() => setExcluir(null)} title={`Excluir ${excluir?.nome ?? "regra"}?`} className="sm:max-w-lg"
        finishLabel="Excluir regra" finishVariant="destructive" busy={!!excluir && busy === excluir.id}
        onFinish={() => { const r = excluir; if (r) void rodar(r.id, () => excluirRegra(contaId, r.id), "Regra excluída").then(() => setExcluir(null)); }}>
        <p className="text-sm text-muted-foreground">A regra sai da conta na Meta. Não dá para desfazer.</p>
      </Modal>
    </>
  );
}
