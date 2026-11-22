"use client";
import { Boxes, ExternalLink, Eye, EyeOff, KeyRound, LogIn } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { Modal } from "@/components/app/modal";
import { cn } from "@/lib/utils";
import { adicionarApp, adicionarUsuarioSistema, conectarPerfil, type Resultado } from "./actions";

type Tipo = "profile" | "system_user" | "app";
export type Preset = { kind?: Tipo; businessId?: string; appId?: string };

const TIPOS: { id: Tipo; title: string; text: string; icon: typeof LogIn }[] = [
  { id: "profile", title: "Perfil do Facebook", text: "Entrar com login", icon: LogIn },
  { id: "system_user", title: "Usuário do sistema", text: "Apenas o token", icon: KeyRound },
  { id: "app", title: "App do Facebook", text: "App ID + Secret + token", icon: Boxes },
];
const STEPS = [{ title: "Tipo de conexão", subtitle: "Como conectar" }, { title: "Credenciais", subtitle: "Dados do acesso" }];
const input = "h-9 w-full rounded-lg border border-white/8 bg-background px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function ConectarModal({ preset, onClose, onDone }: { preset: Preset | null; onClose: () => void; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [tipo, setTipo] = useState<Tipo>("profile");
  const [f, setF] = useState({ businessId: "", token: "", appId: "", appSecret: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [seen, setSeen] = useState<Preset | null>(null);

  // cada abertura recomeça (ou já cai no passo 2, no caso de "Reconectar")
  if (preset && preset !== seen) {
    setSeen(preset);
    setTipo(preset.kind ?? "profile");
    setStep(preset.kind ? 1 : 0);
    setF({ businessId: preset.businessId ?? "", token: "", appId: preset.appId ?? "", appSecret: "" });
    setError(null);
  }
  if (!preset && seen) setSeen(null);

  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const tok = f.token.trim().length >= 10;
  const pronto = tipo === "profile" || (tipo === "system_user" ? /^\d+$/.test(f.businessId.trim()) && tok : /^\d{5,25}$/.test(f.appId.trim()) && f.appSecret.trim().length >= 10 && tok);

  const enviar = () => start(async () => {
    setError(null);
    if (tipo === "profile") return void (await conectarPerfil()); // redireciona ao Facebook
    const r: Resultado = tipo === "system_user"
      ? await adicionarUsuarioSistema({ token: f.token, businessId: f.businessId })
      : await adicionarApp({ appId: f.appId, appSecret: f.appSecret, token: f.token });
    if (r.ok) onDone(); else setError(r.error);
  });

  return (
    <Modal
      open={preset !== null} onClose={onClose} title="Adicionar conexão" steps={STEPS} step={step} busy={busy} error={error}
      onBack={() => { setStep(0); setError(null); }} onNext={() => setStep(1)}
      finishLabel={tipo === "profile" ? "Continuar com o Facebook" : "Validar e sincronizar"} finishDisabled={!pronto} onFinish={enviar}
    >
      {step === 0 ? (
        <div role="radiogroup" aria-label="Tipo de conexão" className="grid gap-3 sm:grid-cols-3">
          {TIPOS.map((t) => (
            <button
              key={t.id} type="button" role="radio" aria-checked={tipo === t.id} onClick={() => setTipo(t.id)}
              className={cn("flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all hover:border-primary/60 active:scale-[0.99]", tipo === t.id ? "border-primary bg-primary/10" : "border-white/10")}
            >
              <t.icon className="size-5 shrink-0 text-primary" />
              <span><span className="block font-medium">{t.title}</span><span className="block text-sm text-muted-foreground">{t.text}</span></span>
            </button>
          ))}
        </div>
      ) : tipo === "profile" ? (
        <p className="text-sm text-muted-foreground">Você será levado ao Facebook para entrar e liberar os acessos. Ao voltar, as contas e páginas são sincronizadas.</p>
      ) : tipo === "system_user" ? (
        <div className="space-y-4">
          <Field label="ID da BM"><input data-autofocus inputMode="numeric" value={f.businessId} onChange={(e) => set("businessId")(e.target.value)} className={input} placeholder="Só números" /></Field>
          <Field label="Token do usuário do sistema"><Secret value={f.token} onChange={set("token")} multiline /></Field>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="App ID"><input data-autofocus inputMode="numeric" value={f.appId} onChange={(e) => set("appId")(e.target.value)} className={input} placeholder="Digite aqui" /></Field>
            <Field label="App Secret"><Secret value={f.appSecret} onChange={set("appSecret")} /></Field>
          </div>
          <p className="border-b border-border pb-4 text-xs text-muted-foreground">Depois de criar o app, você encontra esses dados em <Ajuda href="https://developers.facebook.com/apps">developers.facebook.com/apps</Ajuda></p>
          <Field label="Token de acesso"><Secret value={f.token} onChange={set("token")} multiline /></Field>
          <p className="text-xs text-muted-foreground">Gere o token no <Ajuda href="https://developers.facebook.com/tools/explorer">Graph API Explorer</Ajuda> escolhendo este app e as permissões de anúncios. Ele é trocado por um de longa duração e guardado cifrado.</p>
        </div>
      )}
    </Modal>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="block space-y-1.5 text-sm">{label}{children}</label>;
const Ajuda = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">{children}<ExternalLink className="size-3" /></a>
);

// campo sigiloso: sempre input de uma linha (type=password mascara em qualquer navegador), com olho para mostrar/ocultar
function Secret({ value, onChange, multiline }: { value: string; onChange: (v: string) => void; multiline?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      {multiline ? (
        <textarea
          rows={3} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} placeholder="EAAB... (cole o token aqui)"
          style={show ? undefined : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)}
          className={cn(input, "h-auto resize-none py-2 pr-10 font-mono break-all")}
        />
      ) : (
        <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" spellCheck={false} placeholder="Digite aqui" className={cn(input, "pr-10")} />
      )}
      <button type="button" aria-label={show ? "Ocultar" : "Mostrar"} onClick={() => setShow(!show)} className="absolute right-2 top-2 text-muted-foreground transition-colors hover:text-foreground">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </span>
  );
}
