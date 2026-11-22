"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { createClient } from "@/lib/supabase/browser";

// Chega aqui por /auth/confirm, que já gravou a sessão em cookie; sem sessão o link é inválido.
export default function DefinirSenhaPage() {
  const [pronto, setPronto] = useState<boolean | null>(null);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createClient().auth.getSession().then(({ data }) => setPronto(!!data.session));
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
        {pronto === null ? (
          <p className="text-sm text-muted-foreground">Validando o link...</p>
        ) : !pronto ? (
          <p className="text-sm text-muted-foreground">Link inválido ou expirado. Peça um novo convite ou use "Esqueci a senha".</p>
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
