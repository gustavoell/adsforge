"use client";
import Link from "next/link";
import { useState } from "react";
import { IconEye } from "@/components/icons/tabler";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { IconEyeOff } from "../icons";
import { AuthFrame, headerClass, errorBoxClass, inputClass, cardClass, descriptionClass, eyeButtonClass, primaryButtonClass, labelClass, titleClass } from "../auth-frame";
import { claimOwnership } from "./actions";

export default function LoginPage() {
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErrorMessage("");
    const { error } = await createClient().auth.signInWithPassword({ email: String(f.get("email")), password: String(f.get("senha")) });
    if (error) {
      setErrorMessage("Credenciais inválidas");
      setBusy(false);
      return;
    }
    await claimOwnership();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload after login so the server reads the new cookies and previous state is cleared
    window.location.href = "/dashboard";
  }

  return (
    <AuthFrame
      footer={
        // not in the reference; stays until the owner decides (these are the public URLs of the Meta app registration)
        <footer className="absolute inset-x-0 bottom-4 z-10 flex justify-center gap-4 text-xs text-muted-foreground">
          <Link href="/privacidade" className="hover:text-foreground hover:underline">Privacidade</Link>
          <Link href="/exclusao-de-dados" className="hover:text-foreground hover:underline">Exclusão de dados</Link>
        </footer>
      }
    >
      <div data-slot="card" className={cardClass}>
        <div className={headerClass}>
          <div className={titleClass}>Bem-vindo de volta</div>
          <div className={descriptionClass}>Entre com suas credenciais para acessar sua conta</div>
        </div>
        <form onSubmit={submit}>
          <div className="space-y-4 px-6 pt-6">
            {errorMessage && <div className={errorBoxClass}>{errorMessage}</div>}
            <div className="space-y-2">
              <label htmlFor="email" className={labelClass}>Email</label>
              <input id="email" name="email" type="email" placeholder="seu@email.com" required disabled={busy} autoComplete="email" className={cn(inputClass, "h-12")} />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="password" className={labelClass}>Senha</label>
                <Link href="/esqueci-senha" className="cursor-pointer text-xs text-primary hover:underline">Esqueceu a senha?</Link>
              </div>
              <div className="relative">
                <input id="password" name="senha" type={showPassword ? "text" : "password"} placeholder="••••••••" required disabled={busy} autoComplete="current-password" className={cn(inputClass, "h-12 pr-12")} />
                <button type="button" tabIndex={-1} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShowPassword(!showPassword)} className={eyeButtonClass}>
                  {showPassword ? <IconEyeOff className="size-5" /> : <IconEye className="size-5" />}
                </button>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-center space-y-4 px-6 pt-2">
            <button type="submit" disabled={busy} className={primaryButtonClass}>{busy ? "Entrando..." : "Entrar"}</button>
          </div>
        </form>
      </div>
    </AuthFrame>
  );
}
