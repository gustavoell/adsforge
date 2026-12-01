"use client";
import { Check, KeyRound, ShieldCheck, User, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { atualizarToken, conectarPerfil, renomearConexao, validarCredenciais } from "./actions";
import { Secret } from "./conectar-modal";
import type { ConexaoRow } from "./conexoes-view";

// a etapa Proxy da referência fica de fora (evasão)
const STEPS = [{ title: "Perfil", subtitle: "Renomear o perfil" }, { title: "Apps", subtitle: "Gerenciar Facebook Apps" }];
const TIPO = { profile: "Login do Facebook", system_user: "System User", app: "App" } as const;
const input = "h-9 w-full rounded-lg border border-white/8 bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const readonly = `${input} flex items-center text-muted-foreground opacity-70`;
const selo = "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium";
const icone = "inline-flex size-7 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50";

// App ID mascarado como na referência (4 primeiros + •••• + 4 últimos)
export const mascarar = (id: string) => (id.length > 8 ? `${id.slice(0, 4)}••••${id.slice(-4)}` : id);

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><p className="text-sm font-medium">{label}</p><div className={readonly}>{children}</div></div>;
}

export function EditarModal({ c, permLabel, onClose, onDone, onToken }: {
  c: ConexaoRow | null; permLabel: (p: string) => string; onClose: () => void; onDone: () => void; onToken: (c: ConexaoRow) => void;
}) {
  const [name, setName] = useState("");
  const [step, setStep] = useState(0);
  const [lastId, setLastId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  if (c && c.id !== lastId) { setLastId(c.id); setName(c.name); setStep(0); setError(null); setAviso(null); } // recomeça a cada abertura
  useEffect(() => { if (c) box.current?.focus(); }, [c]);
  if (!c || typeof document === "undefined") return null;

  const salvar = () => start(async () => {
    const r = await renomearConexao({ id: c.id, name });
    if (r.ok) onDone(); else setError(r.error);
  });
  const validar = () => start(async () => {
    setError(null); setAviso(null);
    const r = await validarCredenciais({ id: c.id });
    if (r.ok) setAviso("Credenciais válidas."); else setError(r.error);
  });
  const funcionando = c.status === "ok";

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
                <div><h2 className="text-[18px] font-semibold">Facebook Apps</h2><p className="text-xs text-muted-foreground">O app e o token que este perfil usa para falar com a Meta.</p></div>
                <div className="flex items-center gap-3 rounded-[10px] border border-border bg-card px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[14px] font-medium">{c.name}</span>
                      <span className={cn(selo, "border-primary/30 bg-primary/15 text-primary")}>{TIPO[c.kind]}</span>
                      <span className={cn(selo, "border-border bg-secondary text-muted-foreground")}>Padrão</span>
                      <span className={cn(selo, funcionando ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-400" : "border-amber-500/30 bg-amber-500/15 text-amber-400")}>{funcionando ? "Funcionando" : c.status === "expired" ? "Expirada" : "Erro"}</span>
                    </div>
                    <p className="mt-1 truncate text-[12px] text-muted-foreground">{c.appId ? `App ID: ${mascarar(c.appId)}` : c.businessId ? `BM ${c.businessId}` : "Token do login do Facebook"}</p>
                  </div>
                  <button type="button" className={icone} disabled={busy} onClick={validar} aria-label="Validar credenciais" title="Validar credenciais"><ShieldCheck className="size-4" /></button>
                  {c.kind === "profile"
                    ? <form action={conectarPerfil}><button type="submit" className={icone} aria-label="Atualizar token" title="Atualizar token"><KeyRound className="size-4" /></button></form>
                    : <button type="button" className={icone} disabled={busy} onClick={() => onToken(c)} aria-label="Atualizar token" title="Atualizar token"><KeyRound className="size-4" /></button>}
                </div>
                {aviso && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-400">{aviso}</p>}
                {c.lastError && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{c.lastError}</p>}
                {c.permissions.length > 0 && <Row label="Permissões concedidas"><span className="py-1.5 text-xs">{c.permissions.map(permLabel).join(", ")}</span></Row>}
              </>
            )}
          </div>
          {error && <p role="alert" className="mx-6 mb-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <div className="flex items-center justify-between border-t border-white/8 px-6 py-4">
            {step ? <Button variant="ghost" onClick={() => setStep(0)} disabled={busy}>Voltar</Button> : <span />}
            {step === 0 ? <Button onClick={() => setStep(1)}>Próximo</Button> : <Button onClick={onClose}>Concluir</Button>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// "Atualizar Token de Acesso": só o token, validado antes de ser salvo, na mesma conexão
export function AtualizarToken({ c, onClose, onDone }: { c: ConexaoRow | null; onClose: () => void; onDone: () => void }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [lastId, setLastId] = useState<string | null>(null);
  if (c && c.id !== lastId) { setLastId(c.id); setToken(""); setError(null); }
  return (
    <Modal
      open={!!c} onClose={onClose} title="Atualizar Token de Acesso" className="max-w-lg" bare finishLabel={busy ? "Validando..." : "Salvar"} busy={busy} error={error}
      finishDisabled={token.trim().length < 10}
      onFinish={() => start(async () => {
        setError(null);
        const r = await atualizarToken({ id: c!.id, token });
        if (r.ok) { setToken(""); onDone(); } else setError(r.error);
      })}
    >
      <div className="space-y-2 text-sm">
        <p className="text-muted-foreground">O novo token é validado antes de ser salvo. Ele precisa ser do mesmo {c?.kind === "system_user" ? "usuário do sistema" : "perfil"} de {c?.name}.</p>
        <Secret value={token} onChange={setToken} multiline />
      </div>
    </Modal>
  );
}
