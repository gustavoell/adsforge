"use client";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import type { CleanupAction, CleanupCampaign, CleanupFilter, SetupItem } from "@/lib/meta/setup-rules";
import { cn } from "@/lib/utils";
import { runCleanup, previewCleanup, checkSetup, type CleanupRes } from "./tools-actions";
import type { AdAccountRow } from "./accounts-view";

const data = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("pt-BR") : "—");
const title = (c: AdAccountRow | null) => c?.nickname || c?.name || "";
const Loading = () => <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Consultando a Meta...</p>;

// live fetch whenever the dialog opens for an account
function useLive<T>(account: AdAccountRow | null, load: (id: string) => Promise<({ ok: true } & T) | { ok: false; error: string }>) {
  const [res, setRes] = useState<{ id: string; r: ({ ok: true } & T) | { ok: false; error: string } } | null>(null);
  useEffect(() => {
    if (!account) return;
    let alive = true;
    void load(account.id).then((r) => alive && setRes({ id: account.id, r })).catch(() => alive && setRes({ id: account.id, r: { ok: false, error: "Falha ao consultar." } }));
    return () => { alive = false; };
  }, [account, load]);
  return res && res.id === account?.id ? res.r : null;
}

const ICON = {
  ok: <CheckCircle2 className="size-5 text-success" aria-label="OK" />,
  aviso: <AlertTriangle className="size-5 text-warning" aria-label="Atenção" />,
  erro: <XCircle className="size-5 text-destructive" aria-label="Problema" />,
};

export function SetupCheckModal({ account: account, onClose }: { account: AdAccountRow | null; onClose: () => void }) {
  const r = useLive<{ items: SetupItem[] }>(account, checkSetup);
  return (
    <Modal open={!!account} onClose={onClose} title="Verificar setup" className="max-w-xl" finishLabel="Fechar" onFinish={onClose} error={r && !r.ok ? r.error : null}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{title(account)}: o que a conta precisa para publicar</p>
        {!r ? <Loading /> : r.ok && (
          <ul className="divide-y divide-foreground/8 rounded-xl border border-foreground/8">
            {r.items.map((i) => (
              <li key={i.id} className="flex gap-3 p-3.5 text-sm">
                {ICON[i.state]}
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-3"><span className="font-medium">{i.label}</span><span className="text-right text-muted-foreground">{i.detail}</span></div>
                  {i.tip && <p className="mt-0.5 text-xs text-subtle-foreground">{i.tip}</p>}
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
const FILTERS: [CleanupFilter, string, string][] = [
  ["pausadas", "Pausadas", "Só campanhas pausadas"],
  ["sem_entrega", "Pausadas e sem entrega", "Pausadas e as que a Meta marcou com problema"],
  ["exceto_ativas", "Todas exceto ativas", "Tudo que não está ativo (inclui arquivadas, se for excluir)"],
];

export function CleanupModal({ account: account, onClose }: { account: AdAccountRow | null; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [filter, setFilter] = useState<CleanupFilter>("pausadas");
  const [action, setAction] = useState<CleanupAction>("ARCHIVED");
  const [days, setDays] = useState("");
  const [list, setList] = useState<CleanupCampaign[]>([]);
  const [moreThan, setMoreThan] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [text, setText] = useState("");
  const [res, setRes] = useState<Extract<CleanupRes, { ok: true }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const close = () => { setStep(0); setList([]); setExcluded(new Set()); setText(""); setRes(null); setError(null); setDays(""); onClose(); };
  const chosen = list.filter((c) => !excluded.has(c.id));
  const name = title(account);
  const confirmed = text.trim() === "LIMPAR" || (!!name && text.trim() === name);
  const verb = action === "DELETED" ? "Excluir" : "Arquivar";
  const d = Number(days);

  const preview = () => start(async () => {
    setError(null);
    const r = await previewCleanup({ accountId: account!.id, filter, action, days: days && d > 0 ? Math.floor(d) : null });
    if (!r.ok) return setError(r.error);
    setList(r.campaigns); setMoreThan(r.hasMore); setExcluded(new Set()); setStep(1);
  });
  const run = () => start(async () => {
    setError(null);
    const r = await runCleanup(account!.id, action, chosen.map((c) => c.id));
    if (!r.ok) return setError(r.error);
    setRes(r); setStep(3); router.refresh();
  });
  const toggle = (id: string) => setExcluded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <Modal
      open={!!account} onClose={close} title="Fazer limpeza" className="max-w-4xl" busy={busy} error={error}
      steps={[{ title: "Filtros", subtitle: "O que limpar" }, { title: "Prévia", subtitle: "Confira a lista" }, { title: "Confirmação" }, { title: "Resultado" }]}
      step={step} onBack={() => { setError(null); if (step === 3) { setList([]); setText(""); setRes(null); setStep(0); } else setStep((s) => Math.max(0, s - 1)); }}
      onNext={step === 0 ? preview : () => setStep(2)} nextDisabled={busy || (step === 0 ? days !== "" && !(d > 0) : step === 1 ? !chosen.length : true)}
      finishLabel="Concluir" onFinish={close}
    >
      {step === 0 && (
        <div className="space-y-5 text-sm">
          <p className="text-muted-foreground">{name}: arquive ou exclua campanhas paradas em massa. Campanhas ativas nunca entram.</p>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">Quais campanhas</legend>
            {FILTERS.map(([id, l, hint]) => (
              <label key={id} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3", filter === id ? "border-primary bg-primary/5" : "border-foreground/8")}>
                <input type="radio" name="filtro" checked={filter === id} onChange={() => setFilter(id)} className="mt-0.5 accent-primary" />
                <span><span className="block font-medium">{l}</span><span className="text-xs text-muted-foreground">{hint}</span></span>
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2">
            <span>Só as criadas há mais de</span>
            <input type="number" min={1} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} placeholder="—" className="h-9 w-20 rounded-lg border border-foreground/8 bg-secondary px-3" />
            <span>dias (opcional)</span>
          </label>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">Ação</legend>
            <div className="flex gap-2">
              {([["ARCHIVED", "Arquivar"], ["DELETED", "Excluir"]] as const).map(([id, l]) => (
                <label key={id} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2", action === id ? (id === "DELETED" ? "border-destructive bg-destructive/10" : "border-primary bg-primary/5") : "border-foreground/8")}>
                  <input type="radio" name="acao" checked={action === id} onChange={() => setAction(id)} className="accent-primary" /> {l}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{action === "DELETED" ? "Excluir apaga de vez: não dá para desfazer." : "Arquivar tira da lista, mas dá para ver depois no Gerenciador."}</p>
          </fieldset>
        </div>
      )}
      {step === 1 && (
        <div className="space-y-3 text-sm">
          <p><strong>{list.length}</strong> {list.length === 1 ? "campanha encontrada" : "campanhas encontradas"}{moreThan ? " (mostrando as primeiras 500)" : ""} • {chosen.length} {chosen.length === 1 ? "selecionada" : "selecionadas"}</p>
          {chosen.length > 100 && <p className="rounded-lg bg-warning/10 p-3 text-warning">Cada execução processa até 100 campanhas; rode de novo para o restante.</p>}
          {list.length ? (
            <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-foreground/8">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Selecionar todas" checked={!excluded.size} onChange={() => setExcluded(excluded.size ? new Set() : new Set(list.map((c) => c.id)))} className="accent-primary" /></th>
                    <th className="px-3 py-2 font-medium">Campanha</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Criada em</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-foreground/8">
                  {list.map((c) => (
                    <tr key={c.id} className={cn(excluded.has(c.id) && "opacity-50")}>
                      <td className="px-3 py-2"><input type="checkbox" aria-label={`Incluir ${c.name}`} checked={!excluded.has(c.id)} onChange={() => toggle(c.id)} className="accent-primary" /></td>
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
            <p className="font-medium">{verb} {Math.min(chosen.length, 100)} {chosen.length === 1 ? "campanha" : "campanhas"} da conta {name}.</p>
            <p className="mt-1">{action === "DELETED" ? "A exclusão não pode ser desfeita." : "As campanhas arquivadas saem das listas, mas continuam no Gerenciador."} Antes de cada uma, o status é conferido de novo e as que estiverem ativas são puladas.</p>
          </div>
          <label className="block space-y-1.5">
            <span>Digite o nome da conta (<strong>{name}</strong>) ou <strong>LIMPAR</strong> para confirmar</span>
            <input data-autofocus value={text} onChange={(e) => setText(e.target.value)} className="h-9 w-full rounded-lg border border-foreground/8 bg-secondary px-3" />
          </label>
          <Button variant="destructive" className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90" disabled={!confirmed || busy} onClick={run}>
            {busy ? "Aguarde, isso pode levar alguns minutos..." : `${verb} ${Math.min(chosen.length, 100)} campanhas`}
          </Button>
        </div>
      )}
      {step === 3 && res && (
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-3 gap-3">
            {([[action === "DELETED" ? "Excluídas" : "Arquivadas", res.done], ["Puladas", res.skipped], ["Erros", res.errors]] as const).map(([l, v]) => (
              <div key={l} className="rounded-xl border border-foreground/8 bg-muted/30 p-4"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 text-lg font-semibold">{v}</div></div>
            ))}
          </div>
          {res.stoppedReason && <p role="alert" className="rounded-lg bg-warning/10 p-3 text-warning">Parou antes do fim: {res.stoppedReason}</p>}
          {res.remaining > 0 && <p className="text-muted-foreground">{res.remaining} {res.remaining === 1 ? "campanha ficou" : "campanhas ficaram"} para a próxima execução.</p>}
        </div>
      )}
    </Modal>
  );
}
