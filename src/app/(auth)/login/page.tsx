"use client";
import Link from "next/link";
import { useState } from "react";
import { IconEye } from "@/components/icons/tabler";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { IconEyeOff } from "../icones";
import { Moldura, cabecalho, caixaErro, campo, cartao, descricao, olho, principal, rotulo, titulo } from "../moldura";
import { reivindicarDono } from "./actions";

export default function LoginPage() {
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const [ver, setVer] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErro("");
    const { error } = await createClient().auth.signInWithPassword({ email: String(f.get("email")), password: String(f.get("senha")) });
    if (error) {
      setErro("Credenciais inválidas");
      setBusy(false);
      return;
    }
    await reivindicarDono();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa após login para o servidor ler os cookies novos e limpar estado anterior
    window.location.href = "/dashboard";
  }

  return (
    <Moldura
      rodape={
        // não existe na referência; fica até o dono decidir (são as URLs públicas do cadastro do app da Meta)
        <footer className="absolute inset-x-0 bottom-4 z-10 flex justify-center gap-4 text-xs text-muted-foreground">
          <Link href="/privacidade" className="hover:text-foreground hover:underline">Privacidade</Link>
          <Link href="/exclusao-de-dados" className="hover:text-foreground hover:underline">Exclusão de dados</Link>
        </footer>
      }
    >
      <div data-slot="card" className={cartao}>
        <div className={cabecalho}>
          <div className={titulo}>Bem-vindo de volta</div>
          <div className={descricao}>Entre com suas credenciais para acessar sua conta</div>
        </div>
        <form onSubmit={enviar}>
          <div className="space-y-4 px-6 pt-6">
            {erro && <div className={caixaErro}>{erro}</div>}
            <div className="space-y-2">
              <label htmlFor="email" className={rotulo}>Email</label>
              <input id="email" name="email" type="email" placeholder="seu@email.com" required disabled={busy} autoComplete="email" className={cn(campo, "h-12")} />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="password" className={rotulo}>Senha</label>
                <Link href="/esqueci-senha" className="cursor-pointer text-xs text-primary hover:underline">Esqueceu a senha?</Link>
              </div>
              <div className="relative">
                <input id="password" name="senha" type={ver ? "text" : "password"} placeholder="••••••••" required disabled={busy} autoComplete="current-password" className={cn(campo, "h-12 pr-12")} />
                <button type="button" tabIndex={-1} aria-label={ver ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVer(!ver)} className={olho}>
                  {ver ? <IconEyeOff className="size-5" /> : <IconEye className="size-5" />}
                </button>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-center space-y-4 px-6 pt-2">
            <button type="submit" disabled={busy} className={principal}>{busy ? "Entrando..." : "Entrar"}</button>
          </div>
        </form>
      </div>
    </Moldura>
  );
}
