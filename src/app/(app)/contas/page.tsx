import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import type { AdAccount, BusinessRow, Connection } from "@/lib/db-types";
import { formatMinor } from "@/lib/naming";
import { createClient } from "@/lib/supabase/server";
import { editarConta } from "./actions";

const field = "h-8 rounded-lg border bg-background px-2 text-sm";
type Q = { arq?: string; tipo?: string };

export default async function ContasPage({ searchParams }: { searchParams: Promise<Q> }) {
  const me = await requireMember();
  const dono = me.role === "dono";
  const { arq = "ativas", tipo = "todas" } = await searchParams;
  const sb = await createClient(); // RLS: gestor/visualizador só veem as liberadas
  const [{ data: contas }, { data: bms }, { data: conns }] = await Promise.all([
    sb.from("ad_accounts").select("*").order("name"),
    sb.from("businesses").select("id,connection_id,fb_business_id,name"),
    sb.from("connections").select("id,name"),
  ]);
  const connName = new Map(((conns ?? []) as Pick<Connection, "id" | "name">[]).map((c) => [c.id, c.name]));
  const bmNames = new Map<string, string[]>();
  ((bms ?? []) as BusinessRow[]).forEach((b) => bmNames.set(b.connection_id, [...(bmNames.get(b.connection_id) ?? []), b.name]));

  const lista = ((contas ?? []) as AdAccount[]).filter(
    (c) => (arq === "arquivadas" ? c.archived : !c.archived) && (tipo === "todas" || c.ownership === tipo),
  );
  const link = (k: Partial<Q>) => `/contas?${new URLSearchParams({ arq, tipo, ...k })}`;
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? "bg-primary text-primary-foreground" : ""}`;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Contas de anúncio</h1>
      <div className="flex flex-wrap gap-2">
        {(["ativas", "arquivadas"] as const).map((v) => <a key={v} href={link({ arq: v })} className={chip(arq === v)}>{v === "ativas" ? "Ativas" : "Arquivadas"}</a>)}
        <span className="mx-2" />
        {(["todas", "propria", "cliente"] as const).map((v) => <a key={v} href={link({ tipo: v })} className={chip(tipo === v)}>{v === "todas" ? "Todas" : v === "propria" ? "Próprias" : "Clientes"}</a>)}
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>{["Conta", "BM", "Conexão", "Status", "Moeda", "Gasto", "Saldo", "Pagamento", ...(dono ? ["Ações"] : [])].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className="border-t align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{c.nickname || c.name}</div>
                  {c.nickname && <div className="text-xs text-muted-foreground">{c.name}</div>}
                  <div className="text-xs text-muted-foreground">{c.fb_account_id} · {c.ownership}</div>
                </td>
                <td className="px-3 py-2">{(c.connection_id && bmNames.get(c.connection_id)?.join(", ")) || "—"}</td>
                <td className="px-3 py-2">{(c.connection_id && connName.get(c.connection_id)) || "—"}</td>
                <td className="px-3 py-2">{c.status ?? "—"}</td>
                <td className="px-3 py-2">{c.currency ?? "—"}</td>
                <td className="px-3 py-2">{formatMinor(c.amount_spent, c.currency)}</td>
                <td className="px-3 py-2">{formatMinor(c.balance, c.currency)}</td>
                <td className="px-3 py-2">{c.payment_state ?? "—"}</td>
                {dono && (
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      <form action={editarConta} className="flex gap-1">
                        <input type="hidden" name="id" value={c.id} />
                        <input name="nickname" defaultValue={c.nickname ?? ""} placeholder="Apelido" className={`${field} w-32`} />
                        <Button type="submit" variant="outline" size="sm">Salvar</Button>
                      </form>
                      <form action={editarConta}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="archived" value={String(!c.archived)} />
                        <Button type="submit" variant="outline" size="sm">{c.archived ? "Desarquivar" : "Arquivar"}</Button>
                      </form>
                      <form action={editarConta}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="ownership" value={c.ownership === "propria" ? "cliente" : "propria"} />
                        <Button type="submit" variant="outline" size="sm">Marcar {c.ownership === "propria" ? "cliente" : "própria"}</Button>
                      </form>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={9} className="px-3 py-4 text-muted-foreground">Nenhuma conta.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
