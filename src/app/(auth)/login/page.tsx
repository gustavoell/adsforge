"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { createClient } from "@/lib/supabase/browser";
import { reivindicarDono } from "./actions";

const inputCls = "h-10 w-full rounded-lg border bg-background/60 px-3 text-sm outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/30";

export default function LoginPage() {
  const [esqueci, setEsqueci] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("erro") === "link") setMsg({ tipo: "erro", texto: "Link inválido ou expirado. Peça um novo convite ou use Esqueci a senha." });
  }, []);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    setBusy(true);
    setMsg(null);
    const sb = createClient();
    if (esqueci) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/confirm` });
      setMsg(error ? { tipo: "erro", texto: "Não foi possível enviar o e-mail. Tente de novo." } : { tipo: "ok", texto: "Se o e-mail existir, enviamos um link para redefinir a senha." });
      setBusy(false);
      return;
    }
    const { error } = await sb.auth.signInWithPassword({ email, password: String(f.get("senha")) });
    if (error) {
      setMsg({ tipo: "erro", texto: "E-mail ou senha incorretos." });
      setBusy(false);
      return;
    }
    await reivindicarDono();
    window.location.href = "/dashboard"; // recarga completa para o servidor ver os cookies novos
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden p-4 pb-12">
      {/* brilho de fundo */}
      <div aria-hidden className="bg-brand pointer-events-none absolute -top-40 left-1/2 size-[520px] -translate-x-1/2 rounded-full opacity-20 blur-3xl" />
      <form onSubmit={enviar} className="relative w-full max-w-sm space-y-5 rounded-2xl border bg-card/80 p-8 shadow-2xl backdrop-blur">
        <Logo />
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">{esqueci ? "Redefinir senha" : "Entrar na sua conta"}</h1>
          <p className="text-sm text-muted-foreground">{esqueci ? "Enviaremos um link para o seu e-mail." : "Crie campanhas em massa em todas as suas contas."}</p>
        </div>
        <label className="block space-y-1 text-sm">
          E-mail
          <input name="email" type="email" required autoComplete="email" className={inputCls} />
        </label>
        {!esqueci && (
          <label className="block space-y-1 text-sm">
            Senha
            <input name="senha" type="password" required autoComplete="current-password" className={inputCls} />
          </label>
        )}
        {msg && <p className={msg.tipo === "erro" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.texto}</p>}
        <Button type="submit" className="bg-brand h-10 w-full text-white hover:brightness-110" disabled={busy}>{esqueci ? "Enviar link" : "Entrar"}</Button>
        <button type="button" onClick={() => { setEsqueci(!esqueci); setMsg(null); }} className="text-sm text-primary hover:underline">
          {esqueci ? "Voltar ao login" : "Esqueci a senha"}
        </button>
      </form>
      <footer className="absolute inset-x-0 bottom-4 flex justify-center gap-4 text-xs text-muted-foreground">
        <Link href="/privacidade" className="hover:text-foreground hover:underline">Privacidade</Link>
        <Link href="/exclusao-de-dados" className="hover:text-foreground hover:underline">Exclusão de dados</Link>
      </footer>
    </main>
  );
}
