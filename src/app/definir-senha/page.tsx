"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { createClient } from "@/lib/supabase/browser";

// Destino dos links de convite e de "esqueci a senha": o cliente do Supabase troca o token da URL por sessão.
export default function DefinirSenhaPage() {
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sb = createClient();
    sb.auth.getSession().then(({ data }) => data.session && setPronto(true));
    const { data } = sb.auth.onAuthStateChange((_e, s) => s && setPronto(true));
    return () => data.subscription.unsubscribe();
  }, []);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const senha = String(new FormData(e.currentTarget).get("senha"));
    if (senha.length < 8) return setErro("A senha precisa ter pelo menos 8 caracteres.");
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password: senha });
    if (error) {
      setErro("Não foi possível salvar a senha. O link pode ter expirado.");
      setBusy(false);
      return;
    }
    window.location.href = "/dashboard";
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={enviar} className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6">
        <Logo />
        <h1 className="text-lg font-semibold">Definir senha</h1>
        {!pronto ? (
          <p className="text-sm text-muted-foreground">Validando o link...</p>
        ) : (
          <>
            <label className="block space-y-1 text-sm">
              Nova senha
              <input name="senha" type="password" required minLength={8} autoComplete="new-password" className="h-9 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
            </label>
            {erro && <p className="text-sm text-destructive">{erro}</p>}
            <Button type="submit" className="w-full" disabled={busy}>Salvar senha</Button>
          </>
        )}
      </form>
    </main>
  );
}
