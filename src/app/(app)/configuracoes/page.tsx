import { connection } from "next/server";
import { forbidden } from "next/navigation";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import type { AdAccount, Member } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { convidar, liberarContas, mudarPapel, remover } from "./actions";

const field = "h-9 rounded-lg border bg-background px-3 text-sm";
const papeis = [["dono", "Dono"], ["gestor", "Gestor"], ["visualizador", "Visualizador"]] as const;

export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  await connection(); // dados por requisição
  const me = await requireMember();
  if (me.role !== "dono") forbidden();
  const { erro } = await searchParams;
  const sb = await createClient();
  const [{ data: membros }, { data: contas }, { data: liberadas }] = await Promise.all([
    sb.from("members").select("user_id,name,role").order("name"),
    sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).order("name"),
    sb.from("member_accounts").select("user_id,ad_account_id"),
  ]);
  const lib = new Map<string, Set<string>>();
  (liberadas ?? []).forEach((r) => (lib.get(r.user_id) ?? lib.set(r.user_id, new Set()).get(r.user_id)!).add(r.ad_account_id));

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Configurações</h1>
      <h2 className="text-lg font-medium">Equipe</h2>
      {erro && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}

      <form action={convidar} className="flex flex-wrap items-end gap-2 rounded-xl border p-4">
        <label className="space-y-1 text-sm">Nome<input name="nome" required className={`${field} block`} /></label>
        <label className="space-y-1 text-sm">E-mail<input name="email" type="email" required className={`${field} block`} /></label>
        <label className="space-y-1 text-sm">Papel
          <select name="papel" defaultValue="gestor" className={`${field} block`}>
            {papeis.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <Button type="submit">Convidar</Button>
      </form>

      <ul className="space-y-3">
        {((membros ?? []) as Member[]).map((m) => {
          const eu = m.user_id === me.userId;
          return (
            <li key={m.user_id} className="space-y-3 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{m.name}{eu && " (você)"}</span>
                {!eu && (
                  <div className="flex items-center gap-2">
                    <form action={mudarPapel} className="flex gap-2">
                      <input type="hidden" name="userId" value={m.user_id} />
                      <select name="papel" defaultValue={m.role} className={field}>
                        {papeis.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      <Button type="submit" variant="outline">Mudar papel</Button>
                    </form>
                    <form action={remover}>
                      <input type="hidden" name="userId" value={m.user_id} />
                      <Button type="submit" variant="destructive">Remover</Button>
                    </form>
                  </div>
                )}
              </div>
              {m.role !== "dono" && (
                <form action={liberarContas} className="space-y-2">
                  <input type="hidden" name="userId" value={m.user_id} />
                  <p className="text-sm text-muted-foreground">Contas de anúncio liberadas</p>
                  {((contas ?? []) as Pick<AdAccount, "id" | "name" | "nickname">[]).length === 0 && (
                    <p className="text-sm text-muted-foreground">Nenhuma conta de anúncio importada ainda.</p>
                  )}
                  <div className="grid gap-1 sm:grid-cols-2">
                    {((contas ?? []) as Pick<AdAccount, "id" | "name" | "nickname">[]).map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="contas" value={c.id} defaultChecked={lib.get(m.user_id)?.has(c.id)} />
                        {c.nickname ?? c.name}
                      </label>
                    ))}
                  </div>
                  <Button type="submit" variant="outline">Salvar contas</Button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
