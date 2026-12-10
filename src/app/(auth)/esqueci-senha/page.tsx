"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { IconArrowLeft, IconCheck, IconEye, IconRefresh } from "@/components/icons/tabler";
import { passwordStrength } from "@/lib/auth/password";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { IconEyeOff, IconKey, IconLoader2, IconLock, IconMail } from "../icons";
import { AuthFrame, headerClass, errorBoxClass, inputClass, cardClass, descriptionClass, backLinkClass, eyeButtonClass, primaryButtonClass, iconBoxClass, defaultLabelClass, titleClass } from "../auth-frame";

const STEPS = ["email", "codigo", "senha"] as const;
type Step = (typeof STEPS)[number];
const EMPTY_CODE = ["", "", "", "", "", ""];

function StepIndicator({ current }: { current: Step }) {
  const i = STEPS.indexOf(current);
  return (
    <div className="mb-6 flex items-center justify-center gap-2">
      {STEPS.map((p, n) => (
        <div key={p} className="flex items-center">
          <div className={cn("flex size-8 items-center justify-center rounded-full text-sm font-semibold transition-all", n === i ? "bg-primary text-white" : n < i ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground")}>{n + 1}</div>
          {/* the reference only colors the connector when the current step is 2 ahead */}
          {n < 2 && <div className={cn("mx-1 h-0.5 w-12 transition-all", n < i - 1 ? "bg-primary" : "bg-muted")} />}
        </div>
      ))}
    </div>
  );
}

function StepHeader({ icon: Icon, t, children }: { icon: typeof IconMail; t: string; children: React.ReactNode }) {
  return (
    <div className={cn(headerClass, "text-center")}>
      <div className={cn(iconBoxClass, "bg-primary/10")}><Icon className="size-8 text-primary" /></div>
      <div className={titleClass}>{t}</div>
      <div className={descriptionClass}>{children}</div>
    </div>
  );
}

// 3-step recovery as in the reference: email → 6-digit code (Supabase recovery OTP) → new password
export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState(EMPTY_CODE);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const digitRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // redirectTo keeps the email link working (/auth/confirm → /definir-senha) if the template still sends a link
  const requestCode = () => createClient().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/confirm` });

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMessage("");
    const { error } = await requestCode();
    setBusy(false);
    if (error) return setErrorMessage("Falha ao solicitar recuperação");
    toast.success("Código enviado!", { description: "Verifique sua caixa de entrada e pasta de spam." });
    setCode(EMPTY_CODE);
    setStep("codigo");
    setCooldown(60);
  }

  async function resendCode() {
    setBusy(true);
    setErrorMessage("");
    const { error } = await requestCode();
    setBusy(false);
    if (error) return setErrorMessage("Falha ao solicitar recuperação");
    toast.success("Código reenviado!");
    setCooldown(60);
  }

  async function verifyCode() {
    setBusy(true);
    setErrorMessage("");
    const { error } = await createClient().auth.verifyOtp({ email, token: code.join(""), type: "recovery" });
    setBusy(false);
    if (error) {
      setErrorMessage("Código inválido");
      setCode(EMPTY_CODE);
      digitRefs.current[0]?.focus();
      return;
    }
    toast.success("Código verificado!");
    setStep("senha");
  }

  function typeDigit(i: number, v: string) {
    const d = v.replace(/\D/g, "").slice(-1);
    setCode((c) => c.map((x, j) => (j === i ? d : x)));
    if (d && i < 5) digitRefs.current[i + 1]?.focus();
  }

  function pasteCode(e: React.ClipboardEvent) {
    const d = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (d.length < 6) return;
    e.preventDefault();
    setCode(d.split(""));
    digitRefs.current[5]?.focus();
  }

  async function resetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirmation) return setErrorMessage("As senhas não coincidem");
    if (password.length < 8) return setErrorMessage("A senha deve ter pelo menos 8 caracteres");
    setBusy(true);
    setErrorMessage("");
    const sb = createClient();
    const { error } = await sb.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      return setErrorMessage("Falha ao redefinir senha");
    }
    toast.success("Senha redefinida com sucesso!", { description: "Você já pode fazer login com sua nova senha." });
    await sb.auth.signOut();
    router.push("/login");
  }

  const strength = passwordStrength(password.length);
  const passwordField = (id: string, label: string, value: string, set: (v: string) => void, visible: boolean, setVisible: (v: boolean) => void) => (
    <div className="space-y-2">
      <label htmlFor={id} className={defaultLabelClass}>{label}</label>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} value={value} onChange={(e) => set(e.target.value)} placeholder="••••••••" required disabled={busy} autoComplete="new-password" className={cn(inputClass, "h-9 pr-12")} />
        <button type="button" tabIndex={-1} aria-label={visible ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVisible(!visible)} className={eyeButtonClass}>
          {visible ? <IconEyeOff className="size-5" /> : <IconEye className="size-5" />}
        </button>
      </div>
    </div>
  );

  return (
    <AuthFrame>
      <div data-slot="card" className={cardClass}>
        {step === "email" && (
          <>
            <form onSubmit={submitEmail}>
              <StepHeader icon={IconMail} t="Esqueceu sua senha?">Digite seu email e enviaremos um código para redefinir sua senha.</StepHeader>
              <div className="space-y-4 px-6 pt-6">
                <StepIndicator current={step} />
                {errorMessage && <div className={errorBoxClass}>{errorMessage}</div>}
                <div className="space-y-2">
                  <label htmlFor="email" className={defaultLabelClass}>Email</label>
                  <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" required disabled={busy} autoComplete="email" className={cn(inputClass, "h-9")} />
                </div>
              </div>
              <div className="flex flex-col items-center space-y-4 px-6 pt-2">
                <button type="submit" disabled={busy || !email} className={primaryButtonClass}>{busy ? "Enviando..." : "Enviar código"}</button>
                <Link href="/login" className={backLinkClass}><IconArrowLeft className="size-4" />Voltar para o login</Link>
              </div>
            </form>
          </>
        )}
        {step === "codigo" && (
          <>
            <StepHeader icon={IconKey} t="Digite o código">
              Enviamos um código de 6 dígitos para<br /><span className="font-semibold text-foreground">{email}</span>
            </StepHeader>
            <div className="px-6 pt-6">
              <StepIndicator current={step} />
              {errorMessage && <div className={cn(errorBoxClass, "mb-6 text-center")}>{errorMessage}</div>}
              <div className="mx-auto mb-6 grid max-w-sm grid-cols-6 gap-1.5 sm:gap-4">
                {code.map((c, i) => (
                  <input
                    key={i}
                    ref={(el) => { digitRefs.current[i] = el; }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={c}
                    aria-label={`Dígito ${i + 1}`}
                    autoFocus={i === 0}
                    disabled={busy}
                    onChange={(e) => typeDigit(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Backspace" && !c && i > 0) digitRefs.current[i - 1]?.focus(); }}
                    onPaste={pasteCode}
                    className={cn(inputClass, "h-12 w-full cursor-text rounded-xl border-2 text-center text-2xl font-bold sm:h-14 focus:border-primary focus:ring-2 focus:ring-primary/30")}
                  />
                ))}
              </div>
              <button type="button" onClick={verifyCode} disabled={busy || code.some((c) => !c)} className={cn(primaryButtonClass, "h-12 has-[>svg]:px-3 disabled:cursor-not-allowed")}>
                {busy ? <><IconLoader2 className="mr-2 size-4 animate-spin" />Verificando...</> : <><IconCheck className="mr-2 size-4" />Verificar código</>}
              </button>
            </div>
            <div className="flex flex-col space-y-4 border-t border-border/10 px-6 pt-6">
              <div className="text-center text-sm text-muted-foreground">
                Não recebeu o código?{" "}
                <button type="button" onClick={resendCode} disabled={busy || cooldown > 0} className="cursor-pointer font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50">
                  {busy ? "Enviando..." : cooldown > 0 ? `Reenviar em ${cooldown}s` : <><IconRefresh className="mr-1 inline size-4" />Reenviar código</>}
                </button>
              </div>
              <button type="button" onClick={() => { setStep("email"); setErrorMessage(""); }} className={cn(backLinkClass, "self-center")}><IconArrowLeft className="size-4" />Alterar email</button>
            </div>
          </>
        )}
        {step === "senha" && (
          <>
            <form onSubmit={resetPassword}>
              <StepHeader icon={IconLock} t="Nova senha">Digite sua nova senha abaixo. Use pelo menos 8 caracteres.</StepHeader>
              <div className="space-y-4 px-6 pt-6">
                <StepIndicator current={step} />
                {errorMessage && <div className={errorBoxClass}>{errorMessage}</div>}
                {passwordField("nova", "Nova senha", password, setPassword, showPassword, setShowPassword)}
                {passwordField("confirma", "Confirmar nova senha", confirmation, setConfirmation, showConfirmation, setShowConfirmation)}
                {password && (
                  <div className="space-y-1">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className={cn("h-1 flex-1 rounded-full transition-all", n <= strength.bars ? { forte: "bg-[#15803d] dark:bg-success", boa: "bg-[#b45309] dark:bg-warning", fraca: "bg-destructive" }[strength.level] : "bg-muted")} />
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">{strength.text}</p>
                  </div>
                )}
              </div>
              <div className="flex flex-col items-center space-y-4 px-6 pt-2">
                <button type="submit" disabled={busy || !password || !confirmation || password !== confirmation} className={primaryButtonClass}>{busy ? "Redefinindo..." : "Redefinir senha"}</button>
              </div>
            </form>
          </>
        )}
      </div>
    </AuthFrame>
  );
}
