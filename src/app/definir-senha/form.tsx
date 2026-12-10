"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { IconEye } from "@/components/icons/tabler";
import { passwordError } from "@/lib/auth/password";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { IconEyeOff, IconLock } from "../(auth)/icons";
import { AuthFrame, headerClass, errorBoxClass, inputClass, cardClass, descriptionClass, eyeButtonClass, primaryButtonClass, iconBoxClass, labelClass, titleClass } from "../(auth)/auth-frame";

type FormState = "carregando" | "ok" | "invalido" | "expirado";

// reference notice card: only the centered header with the red padlock
function NoticeCard({ t, d, children }: { t: string; d: string; children?: React.ReactNode }) {
  return (
    <div className={cardClass}>
      <div className={cn(headerClass, "text-center")}>
        <div className={cn(iconBoxClass, "bg-destructive/10")}><IconLock className="size-8 text-destructive" /></div>
        <div className={titleClass}>{t}</div>
        <div className={descriptionClass}>{d}</div>
      </div>
      {children}
    </div>
  );
}

// Arrives here via /auth/confirm, which already stored the session in a cookie; without a session the link is invalid, and ?erro=link means an expired link.
export function SetPasswordForm() {
  const [state, setState] = useState<FormState>("carregando");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("erro") === "link") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL only exists in the browser
      setState("expirado");
      return;
    }
    createClient().auth.getSession().then(({ data }) => setState(data.session ? "ok" : "invalido"));
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problem = passwordError(password, confirmation);
    if (problem) return setErrorMessage(problem);
    setErrorMessage("");
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setErrorMessage("Não foi possível salvar a senha. O link pode ter expirado.");
      setBusy(false);
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload on the session transition so the server reads the updated cookies
    window.location.href = "/dashboard";
  }

  const passwordField = (id: string, label: string, value: string, set: (v: string) => void, visible: boolean, setVisible: (v: boolean) => void, hint?: string) => (
    <div className="space-y-2">
      <label htmlFor={id} className={labelClass}>{label}</label>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} value={value} onChange={(e) => set(e.target.value)} placeholder="••••••••" required disabled={busy} autoComplete="new-password" className={cn(inputClass, "h-12 pr-12")} />
        <button type="button" tabIndex={-1} aria-label={visible ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVisible(!visible)} className={eyeButtonClass}>
          {visible ? <IconEyeOff className="size-5" /> : <IconEye className="size-5" />}
        </button>
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );

  return (
    <AuthFrame stripes={false}>
      {state === "carregando" ? (
        <div className={cardClass}>
          <div className={cn(headerClass, "text-center")}><div className={titleClass}>Carregando...</div></div>
        </div>
      ) : state === "invalido" ? (
        <NoticeCard t="Token inválido. Verifique se o link está completo." d="Link de configuração inválido. Verifique se o link está completo." />
      ) : state === "expirado" ? (
        <NoticeCard t="Link expirado" d="O link de configuração de conta expirou. Solicite um novo email.">
          <div className="flex flex-col space-y-3 px-6 pt-6"><Link href="/login" className={primaryButtonClass}>Voltar para o login</Link></div>
        </NoticeCard>
      ) : (
        <div className={cardClass}>
          <form onSubmit={submit}>
            <div className={cn(headerClass, "text-center")}>
              <div className={cn(iconBoxClass, "bg-primary/10")}><IconLock className="size-8 text-primary" /></div>
              <div className={titleClass}>Definir senha</div>
              <div className={descriptionClass}>Crie uma senha segura para acessar sua conta</div>
            </div>
            <div className="space-y-4 px-6 pt-6">
              {errorMessage && <div className={errorBoxClass}>{errorMessage}</div>}
              {passwordField("senha", "Nova senha", password, setPassword, showPassword, setShowPassword, "Mínimo 8 caracteres, incluindo maiúscula, minúscula, número e caractere especial (!@#$%^&*()_+-=[]'{}'|;':\",./<>?~`)")}
              {passwordField("confirma", "Confirmar senha", confirmation, setConfirmation, showConfirmation, setShowConfirmation)}
            </div>
            <div className="flex flex-col items-center space-y-4 px-6 pt-2">
              <button type="submit" disabled={busy || !password || !confirmation} className={primaryButtonClass}>{busy ? "Carregando..." : "Definir senha"}</button>
            </div>
          </form>
        </div>
      )}
    </AuthFrame>
  );
}
