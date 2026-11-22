"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { createClient } from "@/lib/supabase/browser";
import { reivindicarDono } from "./actions";

const inputCls = "h-9 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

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
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={enviar} className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6">
        <Logo />
        <h1 className="text-lg font-semibold">{esqueci ? "Redefinir senha" : "Entrar"}</h1>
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
        <Button type="submit" className="w-full" disabled={busy}>{esqueci ? "Enviar link" : "Entrar"}</Button>
        <button type="button" onClick={() => { setEsqueci(!esqueci); setMsg(null); }} className="text-sm text-primary hover:underline">
          {esqueci ? "Voltar ao login" : "Esqueci a senha"}
        </button>
      </form>
    </main>
  );
}
