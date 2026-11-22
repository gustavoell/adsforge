"use client";
import { Check, KeyRound, RotateCw, User, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { renomearConexao } from "./actions";
import type { ConexaoRow } from "./conexoes-view";

const STEPS = [{ title: "Perfil", subtitle: "Renomear o perfil" }, { title: "Acesso", subtitle: "Dados da conexão" }];
const TIPO = { profile: "Perfil do Facebook", system_user: "Usuário do sistema", app: "App do Facebook" } as const;
const STATUS = { ok: "Ativa", expired: "Vencida", error: "Erro" } as const;
const input = "h-9 w-full rounded-lg border border-white/8 bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const readonly = `${input} flex items-center text-muted-foreground opacity-70`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><p className="text-sm font-medium">{label}</p><div className={readonly}>{children}</div></div>;
}

export function EditarModal({ c, permLabel, onClose, onDone, onReconectar }: {
  c: ConexaoRow | null; permLabel: (p: string) => string; onClose: () => void; onDone: () => void; onReconectar: (c: ConexaoRow) => void;
}) {
  const [name, setName] = useState("");
  const [step, setStep] = useState(0);
  const [lastId, setLastId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  if (c && c.id !== lastId) { setLastId(c.id); setName(c.name); setStep(0); setError(null); } // recomeça a cada abertura
  useEffect(() => { if (c) box.current?.focus(); }, [c]);
  if (!c || typeof document === "undefined") return null;

  const salvar = () => start(async () => {
    const r = await renomearConexao({ id: c.id, name });
    if (r.ok) onDone(); else setError(r.error);
  });

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div
        ref={box} role="dialog" aria-modal="true" aria-label="Editar perfil" tabIndex={-1}
        onKeyDown={(e) => { if (e.key === "Escape" && !busy) { e.stopPropagation(); onClose(); } }}
        className="relative flex h-[min(520px,90vh)] w-full max-w-3xl overflow-hidden rounded-2xl border border-white/10 bg-card shadow-2xl outline-none"
      >
        <div className="hidden w-60 shrink-0 border-r border-white/8 bg-muted/20 p-5 sm:block">
          <h2 className="text-base font-semibold">Editar perfil</h2>
          <p className="mb-4 text-xs text-muted-foreground">Clique em qualquer etapa para editar</p>
          <ol className="space-y-1">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <button type="button" onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined} className={cn("flex w-full gap-3 rounded-lg p-2 text-left transition-colors hover:bg-primary/10", i === step && "bg-primary/10")}>
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3.5" /></span>
                  <span><span className="block text-sm font-medium">{s.title}</span><span className="block text-xs text-muted-foreground">{s.subtitle}</span></span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex justify-end px-4 pt-3"><Button variant="ghost" size="icon-sm" aria-label="Fechar" onClick={onClose} disabled={busy}><X /></Button></div>
          <div className="flex-1 space-y-4 overflow-y-auto px-6 pb-4">
            {step === 0 ? (
              <>
                <div><h3 className="flex items-center gap-2 font-semibold"><User className="size-4 text-primary" /> Nome do perfil</h3><p className="text-xs text-muted-foreground">Nome descritivo para identificar este perfil. Não altera o nome real na Meta.</p></div>
                <label className="block space-y-1 text-sm font-medium">Nome do perfil
                  <input data-autofocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={input} />
                </label>
                <Row label="Nome / ID na Meta">{c.businessId ?? c.appId ?? c.name}</Row>
                <Button onClick={salvar} disabled={busy || !name.trim() || name.trim() === c.name}>{busy ? "Aguarde..." : "Salvar nome"}</Button>
              </>
            ) : (
              <>
                <h3 className="flex items-center gap-2 font-semibold"><KeyRound className="size-4 text-primary" /> Acesso</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Row label="Tipo">{TIPO[c.kind]}</Row>
                  <Row label="Status">{STATUS[c.status]}</Row>
                  <Row label="Última sincronização">{c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString("pt-BR") : "nunca"}</Row>
                  {c.kind === "app" && <Row label="App ID">{c.appId ?? "-"}</Row>}
                </div>
                {c.lastError && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{c.lastError}</p>}
                {c.permissions.length > 0 && <Row label="Permissões concedidas"><span className="py-1.5 text-xs">{c.permissions.map(permLabel).join(", ")}</span></Row>}
                {c.kind !== "profile" && <Button variant="outline" onClick={() => onReconectar(c)}><RotateCw /> Reconectar</Button>}
              </>
            )}
          </div>
          {error && <p role="alert" className="mx-6 mb-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <div className="flex items-center justify-between border-t border-white/8 px-6 py-4">
            <Button variant="ghost" onClick={step ? () => setStep(0) : onClose} disabled={busy}>{step ? "Voltar" : "Cancelar"}</Button>
            {step === 0 ? <Button onClick={() => setStep(1)}>Próximo</Button> : <Button onClick={onClose}>Concluir</Button>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
