"use client";
import { ArrowLeft, ArrowRight, Boxes, Check, ExternalLink, Eye, EyeOff, KeyRound, Link2, LogIn, PlayCircle, Plug, UserCog, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { adicionarApp, adicionarUsuarioSistema, conectarPerfil, type Resultado } from "./actions";

type Tipo = "profile" | "system_user" | "app";
export type Preset = { kind?: Tipo; businessId?: string; appId?: string };

// passo 1: forma de conexão (no lugar do passo de proxy da referência)
const FORMAS: { id: Tipo; title: string; badge?: string; text: string; icon: typeof LogIn }[] = [
  { id: "profile", title: "Login do Facebook", badge: "Recomendado", text: "Para quem gerencia anúncios pelo próprio perfil. Você entra no Facebook, libera os acessos e o AdsForge sincroniza contas e páginas.", icon: LogIn },
  { id: "system_user", title: "Usuário do sistema", text: "Para estruturas centralizadas numa BM. Só precisa do ID da BM e do token.", icon: UserCog },
  { id: "app", title: "App do Facebook", badge: "Avançado", text: "Para quem tem um app próprio na Meta: App ID, App Secret e token.", icon: Boxes },
];
const STEPS = [
  { title: "Conexão", subtitle: "Forma de conectar", icon: Link2 },
  { title: "Credenciais", subtitle: "App ID, Secret e Token", icon: KeyRound },
];
const input = "h-10 w-full rounded-[8px] border border-input bg-secondary px-3 text-[14px] outline-none transition-colors placeholder:text-subtle-foreground hover:border-primary/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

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

  const open = preset !== null;
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, busy, onClose]);
  if (!open) return null;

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
    <div className="animate-in fade-in-0 fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 duration-150" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="conectar-titulo" className="animate-in zoom-in-95 relative flex h-[min(720px,92vh)] w-full max-w-[1024px] gap-6 overflow-hidden rounded-[14px] border border-border bg-background p-6 shadow-2xl shadow-black/60 duration-150">
        <button type="button" aria-label="Fechar" onClick={onClose} disabled={busy} className="absolute right-4 top-4 z-10 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"><X className="size-4" /></button>

        {/* coluna das etapas */}
        <aside className="hidden w-[288px] shrink-0 flex-col border-r border-border bg-muted/30 p-6 md:flex">
          <h2 id="conectar-titulo" className="flex items-center gap-2 text-[18px] font-semibold"><Facebook className="size-5 text-primary" /> Adicionar Perfil</h2>
          <p className="mt-1 text-[12px] text-muted-foreground">Configure seu perfil do Facebook</p>
          <ol className="mt-7 space-y-2">
            {STEPS.map((s, i) => {
              const done = i < step;
              const active = i === step;
              return (
                <li key={s.title} className="relative">
                  {i < STEPS.length - 1 && <span aria-hidden className={cn("absolute left-[25px] top-[46px] h-3 w-px", done ? "bg-primary" : "bg-border")} />}
                  <button type="button" disabled={busy} onClick={() => { setStep(i); setError(null); }} aria-current={active ? "step" : undefined}
                    className={cn("flex w-full items-center gap-3 rounded-[10px] border px-2 py-1.5 text-left transition-colors", active ? "border-primary/30 bg-primary/10" : "border-transparent hover:bg-secondary")}>
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors", done || active ? "border-primary bg-primary text-white" : "border-white/20 text-muted-foreground")}>
                      {done ? <Check className="size-4" /> : <s.icon className="size-4" />}
                    </span>
                    <span>
                      <span className={cn("block text-[14px] font-medium", active || done ? "text-primary" : "text-muted-foreground")}>{s.title}</span>
                      <span className="block text-[12px] text-muted-foreground">{s.subtitle}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* conteúdo */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto pr-5 pt-0">
            {step === 0 ? (
              <>
                <Titulo icon={Plug} title="Pronto para conectar seu Facebook" text="Escolha como o AdsForge vai acessar suas contas de anúncio e páginas." />
                <div role="radiogroup" aria-label="Forma de conexão" className="mt-5 grid items-start gap-3 sm:grid-cols-3">
                  {FORMAS.map((t) => (
                    <button
                      key={t.id} type="button" role="radio" aria-checked={tipo === t.id} onClick={() => setTipo(t.id)}
                      className={cn("flex flex-col items-start gap-3 rounded-[14px] border-2 p-4 text-left transition-all active:scale-[0.99]", tipo === t.id ? "border-primary bg-primary/10 shadow-[0_0_18px_-6px] shadow-primary/60" : "border-border hover:border-primary/50")}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", tipo === t.id ? "bg-primary text-white" : "bg-secondary text-muted-foreground")}><t.icon className="size-[18px]" /></span>
                        <span>
                          <span className="block text-[16px] font-medium">{t.title}</span>
                          {t.badge && <span className="mt-0.5 inline-block rounded-[5px] bg-white/8 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">{t.badge}</span>}
                        </span>
                      </span>
                      <span className="text-[13px] leading-relaxed text-muted-foreground">{t.text}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : tipo === "profile" ? (
              <>
                <Titulo icon={Facebook} title="Conectar com o Facebook" text="Você vai para o Facebook, entra na sua conta e libera os acessos pedidos." />
                <ul className="mt-5 space-y-3 rounded-[14px] border border-border bg-background/60 p-5 text-[14px] text-muted-foreground">
                  <li className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" /> Marque todas as contas de anúncio, páginas e BMs que a equipe vai usar.</li>
                  <li className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" /> Ao voltar, o AdsForge sincroniza contas, páginas, pixels e catálogos sozinho.</li>
                  <li className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" /> O acesso fica guardado cifrado e nunca aparece no navegador.</li>
                </ul>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <Titulo icon={Facebook} title="Adicionar Perfil Manualmente" text="Conecte um perfil do Facebook usando as credenciais do app e um token de acesso." />
                  <Link href="/tutoriais/conectar-perfil" className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] bg-violet-600 px-3 text-[13px] font-semibold text-white shadow-md shadow-violet-600/30 transition hover:brightness-110">
                    <PlayCircle className="size-4" /> Ver tutorial passo a passo
                  </Link>
                </div>
                <div role="radiogroup" aria-label="Tipo de credencial" className="mt-5 grid gap-3 sm:grid-cols-2">
                  {([
                    { id: "system_user", title: "Usuário do sistema", sub: "Apenas o token", text: "Ideal para estruturas centralizadas em uma BM.", icon: UserCog },
                    { id: "app", title: "App do Facebook", sub: "App ID + App Secret + Token", text: "Para quem concentra todos os ativos num app próprio.", icon: Boxes },
                  ] as const).map((c) => (
                    <button key={c.id} type="button" role="radio" aria-checked={tipo === c.id} onClick={() => setTipo(c.id)}
                      className={cn("flex flex-col items-start gap-2 rounded-[14px] border-2 p-4 text-left transition-all", tipo === c.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/50")}>
                      <span className="flex items-center gap-2.5">
                        <span className={cn("flex size-9 items-center justify-center rounded-full", tipo === c.id ? "bg-primary/20 text-primary" : "bg-secondary text-muted-foreground")}><c.icon className="size-[18px]" /></span>
                        <span className="text-[14px] font-semibold">{c.title}</span>
                      </span>
                      <span className={cn("text-[13px]", tipo === c.id ? "text-primary" : "text-muted-foreground")}>{c.sub}</span>
                      <span className="text-[12px] italic text-subtle-foreground">{c.text}</span>
                    </button>
                  ))}
                </div>

                {tipo === "system_user" ? (
                  <div className="mt-5 space-y-4">
                    <Field label="ID da BM"><input autoFocus inputMode="numeric" value={f.businessId} onChange={(e) => set("businessId")(e.target.value)} className={input} placeholder="Digite aqui" /></Field>
                    <p className="border-b border-border pb-4 text-[13px] text-muted-foreground">O ID da BM aparece em <Ajuda href="https://business.facebook.com/settings/info">Configurações do negócio › Informações</Ajuda></p>
                    <Field label={<><KeyRound className="size-4" /> Token de acesso</>}><Secret value={f.token} onChange={set("token")} multiline /></Field>
                    <p className="text-[13px] text-muted-foreground">Gere o token do usuário do sistema em <Ajuda href="https://business.facebook.com/settings/system-users">Configurações do negócio › Usuários do sistema</Ajuda></p>
                  </div>
                ) : (
                  <div className="mt-5 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="App ID"><input autoFocus inputMode="numeric" value={f.appId} onChange={(e) => set("appId")(e.target.value)} className={input} placeholder="Digite aqui" /></Field>
                      <Field label="App Secret"><Secret value={f.appSecret} onChange={set("appSecret")} /></Field>
                    </div>
                    <p className="border-b border-border pb-4 text-[13px] text-muted-foreground">Depois de criar o app, você encontra esses dados em <Ajuda href="https://developers.facebook.com/apps">developers.facebook.com/apps</Ajuda></p>
                    <Field label={<><KeyRound className="size-4" /> Token de acesso</>}><Secret value={f.token} onChange={set("token")} multiline /></Field>
                    <p className="text-[13px] text-muted-foreground">Gere o token em <Ajuda href="https://developers.facebook.com/tools/explorer">developers.facebook.com/tools/explorer</Ajuda> escolhendo este app. Ele é trocado por um de longa duração e guardado cifrado.</p>
                  </div>
                )}
              </>
            )}
            {error && <p role="alert" className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-[14px] text-destructive">{error}</p>}
          </div>

          <footer className="flex items-center justify-between gap-3 border-t border-border pt-4 pr-5">
            <button type="button" disabled={busy} onClick={() => (step === 0 ? onClose() : (setStep(0), setError(null)))} className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-input bg-secondary px-3.5 text-[14px] font-medium transition-colors hover:border-primary/50 disabled:opacity-50">
              <ArrowLeft className="size-4" /> Voltar
            </button>
            {step === 0 ? (
              <button type="button" onClick={() => setStep(1)} className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-primary px-4 text-[14px] font-medium text-white transition hover:brightness-110">
                Próximo <ArrowRight className="size-4" />
              </button>
            ) : (
              <button type="button" disabled={!pronto || busy} onClick={enviar} className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-primary px-4 text-[14px] font-medium text-white transition hover:brightness-110 disabled:opacity-50">
                <Facebook className="size-4" />
                {busy ? "Aguarde..." : tipo === "profile" ? "Continuar com o Facebook" : "Validar credenciais e sincronizar perfil"}
              </button>
            )}
          </footer>
        </div>
      </div>
    </div>
  );
}

// logo "f" (a lucide não traz ícones de marca)
function Facebook({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}><path d="M14 8.5V6.8c0-.8.2-1.3 1.4-1.3H17V2.2C16.7 2.1 15.6 2 14.4 2 11.9 2 10.2 3.5 10.2 6.3v2.2H7.5v3.7h2.7V22H14v-9.8h2.7l.4-3.7H14z" /></svg>;
}

const Titulo = ({ icon: Icon, title, text }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string }) => (
  <div>
    <h3 className="flex items-center gap-2 text-[18px] font-semibold"><Icon className="size-5 text-primary" /> {title}</h3>
    <p className="mt-1 text-[14px] text-muted-foreground">{text}</p>
  </div>
);
const Field = ({ label, children }: { label: ReactNode; children: ReactNode }) => <label className="block space-y-1.5"><span className="flex items-center gap-1.5 text-[14px] font-semibold">{label}</span>{children}</label>;
const Ajuda = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">{children}<ExternalLink className="size-3" /></a>
);

// campo sigiloso com olho para mostrar/ocultar (o textarea esconde com -webkit-text-security)
function Secret({ value, onChange, multiline }: { value: string; onChange: (v: string) => void; multiline?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      {multiline ? (
        <textarea
          rows={3} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} placeholder="EAAB... (cole seu token aqui)"
          style={show ? undefined : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)}
          className={cn(input, "h-auto resize-none py-2.5 pr-10 font-mono break-all")}
        />
      ) : (
        <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" spellCheck={false} placeholder="Digite aqui" className={cn(input, "pr-10")} />
      )}
      <button type="button" aria-label={show ? "Ocultar" : "Mostrar"} onClick={() => setShow(!show)} className="absolute right-3 top-3 text-muted-foreground transition-colors hover:text-foreground">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </span>
  );
}
