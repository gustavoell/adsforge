"use client";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import type { CleanupAcao, CleanupCampaign, CleanupFiltro, SetupItem } from "@/lib/meta/setup-rules";
import { cn } from "@/lib/utils";
import { anunciosRejeitados, executarLimpeza, previaLimpeza, verificarSetup, type AdRejeitado, type LimpezaRes } from "./ferramentas-actions";
import type { ContaRow } from "./contas-view";

const data = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("pt-BR") : "—");
const titulo = (c: ContaRow | null) => c?.nickname || c?.name || "";
const Carregando = () => <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Consultando a Meta...</p>;

// busca ao vivo sempre que a janela abre para uma conta
function useLive<T>(conta: ContaRow | null, load: (id: string) => Promise<({ ok: true } & T) | { ok: false; error: string }>) {
  const [res, setRes] = useState<{ id: string; r: ({ ok: true } & T) | { ok: false; error: string } } | null>(null);
  useEffect(() => {
    if (!conta) return;
    let vivo = true;
    void load(conta.id).then((r) => vivo && setRes({ id: conta.id, r })).catch(() => vivo && setRes({ id: conta.id, r: { ok: false, error: "Falha ao consultar." } }));
    return () => { vivo = false; };
  }, [conta, load]);
  return res && res.id === conta?.id ? res.r : null;
}

function Pills<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div role="tablist" className="inline-flex gap-1 rounded-[10px] bg-muted p-[3px]">
      {items.map(([id, l]) => (
        <button key={id} role="tab" type="button" aria-selected={value === id} onClick={() => onChange(id)}
          className={cn("h-[29px] rounded-[8px] px-3 text-sm font-medium transition-colors", value === id ? "bg-secondary text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{l}</button>
      ))}
    </div>
  );
}

export function AnunciosRejeitados({ conta, onClose }: { conta: ContaRow | null; onClose: () => void }) {
  const r = useLive<{ act: string; ads: AdRejeitado[] }>(conta, anunciosRejeitados);
  const [tab, setTab] = useState<"DISAPPROVED" | "WITH_ISSUES">("DISAPPROVED");
  const ads = r?.ok ? r.ads.filter((a) => a.status === tab) : [];
  const n = (s: string) => (r?.ok ? r.ads.filter((a) => a.status === s).length : 0);
  return (
    <Modal open={!!conta} onClose={onClose} title="Anúncios rejeitados" className="max-w-3xl" finishLabel="Fechar" onFinish={onClose} error={r && !r.ok ? r.error : null}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{titulo(conta)}: anúncios com problema na revisão da Meta (até 100)</p>
        <Pills value={tab} onChange={setTab} items={[["DISAPPROVED", `Reprovados (${n("DISAPPROVED")})`], ["WITH_ISSUES", `Com problemas (${n("WITH_ISSUES")})`]]} />
        {!r ? <Carregando /> : r.ok && (ads.length ? (
          <ul className="divide-y divide-white/8 rounded-xl border border-white/8">
            {ads.map((a) => (
              <li key={a.id} className="space-y-1.5 p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{a.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{a.campanha} › {a.conjunto} • {data(a.updated)}</div>
                  </div>
                  <a className="inline-flex shrink-0 items-center gap-1 text-xs text-primary hover:underline" target="_blank" rel="noopener noreferrer"
                    href={`https://adsmanager.facebook.com/adsmanager/manage/ads?act=${r.act}&selected_ad_ids=${a.id}`}>Abrir no Gerenciador <ExternalLink className="size-3" /></a>
                </div>
                {a.motivos.length
                  ? <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-400">{a.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
                  : <p className="text-xs text-muted-foreground">A Meta não informou o motivo.</p>}
              </li>
            ))}
          </ul>
        ) : <p className="py-6 text-center text-sm text-muted-foreground">{tab === "DISAPPROVED" ? "Nenhum anúncio reprovado." : "Nenhum anúncio com problema."}</p>)}
      </div>
    </Modal>
  );
}

const ICON = {
  ok: <CheckCircle2 className="size-5 text-emerald-400" aria-label="OK" />,
  aviso: <AlertTriangle className="size-5 text-amber-400" aria-label="Atenção" />,
  erro: <XCircle className="size-5 text-destructive" aria-label="Problema" />,
};

export function VerificarSetup({ conta, onClose }: { conta: ContaRow | null; onClose: () => void }) {
  const r = useLive<{ items: SetupItem[] }>(conta, verificarSetup);
  return (
    <Modal open={!!conta} onClose={onClose} title="Verificar setup" className="max-w-xl" finishLabel="Fechar" onFinish={onClose} error={r && !r.ok ? r.error : null}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{titulo(conta)}: o que a conta precisa para publicar</p>
        {!r ? <Carregando /> : r.ok && (
          <ul className="divide-y divide-white/8 rounded-xl border border-white/8">
            {r.items.map((i) => (
              <li key={i.id} className="flex gap-3 p-3.5 text-sm">
                {ICON[i.state]}
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-3"><span className="font-medium">{i.label}</span><span className="text-right text-muted-foreground">{i.detail}</span></div>
                  {i.dica && <p className="mt-0.5 text-xs text-subtle-foreground">{i.dica}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

const STATUS: Record<string, string> = { PAUSED: "Pausada", WITH_ISSUES: "Com problemas", IN_PROCESS: "Em processamento", ARCHIVED: "Arquivada" };
const FILTROS: [CleanupFiltro, string, string][] = [
  ["pausadas", "Pausadas", "Só campanhas pausadas"],
  ["sem_entrega", "Pausadas e sem entrega", "Pausadas e as que a Meta marcou com problema"],
  ["exceto_ativas", "Todas exceto ativas", "Tudo que não está ativo (inclui arquivadas, se for excluir)"],
];

export function FazerLimpeza({ conta, onClose }: { conta: ContaRow | null; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [filtro, setFiltro] = useState<CleanupFiltro>("pausadas");
  const [acao, setAcao] = useState<CleanupAcao>("ARCHIVED");
  const [dias, setDias] = useState("");
  const [lista, setLista] = useState<CleanupCampaign[]>([]);
  const [maisQue, setMaisQue] = useState(false);
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [texto, setTexto] = useState("");
  const [res, setRes] = useState<Extract<LimpezaRes, { ok: true }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const fechar = () => { setStep(0); setLista([]); setFora(new Set()); setTexto(""); setRes(null); setError(null); setDias(""); onClose(); };
  const escolhidas = lista.filter((c) => !fora.has(c.id));
  const nome = titulo(conta);
  const confirmado = texto.trim() === "LIMPAR" || (!!nome && texto.trim() === nome);
  const verbo = acao === "DELETED" ? "Excluir" : "Arquivar";
  const d = Number(dias);

  const previa = () => start(async () => {
    setError(null);
    const r = await previaLimpeza({ accountId: conta!.id, filtro, acao, dias: dias && d > 0 ? Math.floor(d) : null });
    if (!r.ok) return setError(r.error);
    setLista(r.campanhas); setMaisQue(r.maisQue); setFora(new Set()); setStep(1);
  });
  const executar = () => start(async () => {
    setError(null);
    const r = await executarLimpeza(conta!.id, acao, escolhidas.map((c) => c.id));
    if (!r.ok) return setError(r.error);
    setRes(r); setStep(3); router.refresh();
  });
  const toggle = (id: string) => setFora((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <Modal
      open={!!conta} onClose={fechar} title="Fazer limpeza" className="max-w-4xl" busy={busy} error={error}
      steps={[{ title: "Filtros", subtitle: "O que limpar" }, { title: "Prévia", subtitle: "Confira a lista" }, { title: "Confirmação" }, { title: "Resultado" }]}
      step={step} onBack={() => { setError(null); if (step === 3) { setLista([]); setTexto(""); setRes(null); setStep(0); } else setStep((s) => Math.max(0, s - 1)); }}
      onNext={step === 0 ? previa : () => setStep(2)} nextDisabled={busy || (step === 0 ? dias !== "" && !(d > 0) : step === 1 ? !escolhidas.length : true)}
      finishLabel="Concluir" onFinish={fechar}
    >
      {step === 0 && (
        <div className="space-y-5 text-sm">
          <p className="text-muted-foreground">{nome}: arquive ou exclua campanhas paradas em massa. Campanhas ativas nunca entram.</p>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">Quais campanhas</legend>
            {FILTROS.map(([id, l, dica]) => (
              <label key={id} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3", filtro === id ? "border-primary bg-primary/5" : "border-white/8")}>
                <input type="radio" name="filtro" checked={filtro === id} onChange={() => setFiltro(id)} className="mt-0.5 accent-primary" />
                <span><span className="block font-medium">{l}</span><span className="text-xs text-muted-foreground">{dica}</span></span>
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2">
            <span>Só as criadas há mais de</span>
            <input type="number" min={1} inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value)} placeholder="—" className="h-9 w-20 rounded-lg border border-white/8 bg-secondary px-3" />
            <span>dias (opcional)</span>
          </label>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">Ação</legend>
            <div className="flex gap-2">
              {([["ARCHIVED", "Arquivar"], ["DELETED", "Excluir"]] as const).map(([id, l]) => (
                <label key={id} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2", acao === id ? (id === "DELETED" ? "border-destructive bg-destructive/10" : "border-primary bg-primary/5") : "border-white/8")}>
                  <input type="radio" name="acao" checked={acao === id} onChange={() => setAcao(id)} className="accent-primary" /> {l}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{acao === "DELETED" ? "Excluir apaga de vez: não dá para desfazer." : "Arquivar tira da lista, mas dá para ver depois no Gerenciador."}</p>
          </fieldset>
        </div>
      )}
      {step === 1 && (
        <div className="space-y-3 text-sm">
          <p><strong>{lista.length}</strong> {lista.length === 1 ? "campanha encontrada" : "campanhas encontradas"}{maisQue ? " (mostrando as primeiras 500)" : ""} • {escolhidas.length} {escolhidas.length === 1 ? "selecionada" : "selecionadas"}</p>
          {escolhidas.length > 100 && <p className="rounded-lg bg-amber-500/10 p-3 text-amber-400">Cada execução processa até 100 campanhas; rode de novo para o restante.</p>}
          {lista.length ? (
            <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-white/8">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Selecionar todas" checked={!fora.size} onChange={() => setFora(fora.size ? new Set() : new Set(lista.map((c) => c.id)))} className="accent-primary" /></th>
                    <th className="px-3 py-2 font-medium">Campanha</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Criada em</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {lista.map((c) => (
                    <tr key={c.id} className={cn(fora.has(c.id) && "opacity-50")}>
                      <td className="px-3 py-2"><input type="checkbox" aria-label={`Incluir ${c.name}`} checked={!fora.has(c.id)} onChange={() => toggle(c.id)} className="accent-primary" /></td>
                      <td className="px-3 py-2">{c.name}</td>
                      <td className="px-3 py-2 text-muted-foreground">{STATUS[c.effective_status] ?? c.effective_status}</td>
                      <td className="px-3 py-2 text-muted-foreground">{data(c.created_time)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="py-6 text-center text-muted-foreground">Nenhuma campanha casa com esses filtros.</p>}
        </div>
      )}
      {step === 2 && (
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive">
            <p className="font-medium">{verbo} {Math.min(escolhidas.length, 100)} {escolhidas.length === 1 ? "campanha" : "campanhas"} da conta {nome}.</p>
            <p className="mt-1">{acao === "DELETED" ? "A exclusão não pode ser desfeita." : "As campanhas arquivadas saem das listas, mas continuam no Gerenciador."} Antes de cada uma, o status é conferido de novo e as que estiverem ativas são puladas.</p>
          </div>
          <label className="block space-y-1.5">
            <span>Digite o nome da conta (<strong>{nome}</strong>) ou <strong>LIMPAR</strong> para confirmar</span>
            <input data-autofocus value={texto} onChange={(e) => setTexto(e.target.value)} className="h-9 w-full rounded-lg border border-white/8 bg-secondary px-3" />
          </label>
          <Button variant="destructive" className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90" disabled={!confirmado || busy} onClick={executar}>
            {busy ? "Aguarde, isso pode levar alguns minutos..." : `${verbo} ${Math.min(escolhidas.length, 100)} campanhas`}
          </Button>
        </div>
      )}
      {step === 3 && res && (
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-3 gap-3">
            {([[acao === "DELETED" ? "Excluídas" : "Arquivadas", res.feitas], ["Puladas", res.puladas], ["Erros", res.erros]] as const).map(([l, v]) => (
              <div key={l} className="rounded-xl border border-white/8 bg-muted/30 p-4"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 text-lg font-semibold">{v}</div></div>
            ))}
          </div>
          {res.parou && <p role="alert" className="rounded-lg bg-amber-500/10 p-3 text-amber-400">Parou antes do fim: {res.parou}</p>}
          {res.restantes > 0 && <p className="text-muted-foreground">{res.restantes} {res.restantes === 1 ? "campanha ficou" : "campanhas ficaram"} para a próxima execução.</p>}
        </div>
      )}
    </Modal>
  );
}
