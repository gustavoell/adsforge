import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import type { Connection } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { adicionarUsuarioSistema, conectarPerfil, removerConexao, sincronizar } from "./actions";
import { RemoverButton } from "./remover-button";

const field = "h-9 rounded-lg border bg-background px-3 text-sm";
const saude = { ok: "ok", expired: "vencida", error: "erro" } as const;

export default async function ConexoesPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const me = await requireMember();
  const dono = me.role === "dono";
  const { erro } = await searchParams;
  const sb = await createClient();
  // colunas explícitas: token_enc nunca sai do servidor
  const [{ data: conexoes }, { data: contas }] = await Promise.all([
    sb.from("connections").select("id,kind,name,fb_business_id,status,last_error,last_sync_at").order("name"),
    sb.from("ad_accounts").select("connection_id,status"),
  ]);
  const total = new Map<string, number>();
  (contas ?? []).filter((c) => c.connection_id && c.status !== "sumiu").forEach((c) => total.set(c.connection_id!, (total.get(c.connection_id!) ?? 0) + 1));

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Conexões</h1>
      {erro && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}

      {dono && (
        <div className="grid gap-3 sm:grid-cols-2">
          <form action={conectarPerfil} className="space-y-2 rounded-xl border p-4">
            <p className="text-sm text-muted-foreground">Entre com o Facebook e libere os acessos pedidos.</p>
            <Button type="submit">Conectar perfil do Facebook</Button>
          </form>
          <form action={adicionarUsuarioSistema} className="space-y-2 rounded-xl border p-4">
            <p className="text-sm font-medium">Adicionar usuário do sistema</p>
            <input name="businessId" required inputMode="numeric" placeholder="ID da BM" className={`${field} w-full`} />
            <input name="token" required type="password" autoComplete="off" placeholder="Token do usuário do sistema" className={`${field} w-full`} />
            <Button type="submit">Adicionar usuário do sistema</Button>
          </form>
        </div>
      )}

      <ul className="space-y-3">
        {((conexoes ?? []) as Pick<Connection, "id" | "kind" | "name" | "fb_business_id" | "status" | "last_error" | "last_sync_at">[]).map((c) => (
          <li key={c.id} className="space-y-2 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-medium">{c.name}</span>{" "}
                <span className="text-sm text-muted-foreground">
                  {c.kind === "profile" ? "Perfil do Facebook" : `Usuário do sistema (BM ${c.fb_business_id})`}
                </span>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs ${c.status === "ok" ? "bg-muted" : "bg-destructive/10 text-destructive"}`}>{saude[c.status]}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {total.get(c.id) ?? 0} contas · última sincronização {c.last_sync_at ? new Date(c.last_sync_at).toLocaleString("pt-BR") : "nunca"}
            </p>
            {c.last_error && <p className="text-sm text-destructive">{c.last_error}</p>}
            {dono && (
              <div className="flex flex-wrap items-start gap-2">
                <form action={sincronizar}>
                  <input type="hidden" name="id" value={c.id} />
                  <Button type="submit" variant="outline">Sincronizar</Button>
                </form>
                {c.kind === "profile" ? (
                  <form action={conectarPerfil}><Button type="submit" variant="outline">Reconectar</Button></form>
                ) : (
                  <details className="rounded-lg border px-3 py-1 text-sm">
                    <summary className="cursor-pointer py-1">Reconectar</summary>
                    <form action={adicionarUsuarioSistema} className="flex gap-2 py-2">
                      <input type="hidden" name="businessId" value={c.fb_business_id ?? ""} />
                      <input name="token" required type="password" autoComplete="off" placeholder="Novo token" className={field} />
                      <Button type="submit">Salvar</Button>
                    </form>
                  </details>
                )}
                <RemoverButton id={c.id} nome={c.name} action={removerConexao} />
              </div>
            )}
          </li>
        ))}
        {!conexoes?.length && <li className="text-sm text-muted-foreground">Nenhuma conexão ainda.</li>}
      </ul>
    </div>
  );
}
