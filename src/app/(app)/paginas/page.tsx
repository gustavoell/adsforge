import { requireMember } from "@/lib/auth/require-member";
import type { Page } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";

export default async function PaginasPage() {
  await requireMember();
  const sb = await createClient();
  const [{ data: paginas }, { data: conns }] = await Promise.all([
    sb.from("pages").select("id,connection_id,fb_page_id,name,ig_account_id,ig_username,can_advertise").order("name"),
    sb.from("connections").select("id,name"),
  ]);
  const connName = new Map((conns ?? []).map((c) => [c.id as string, c.name as string]));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Páginas</h1>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>{["Página", "Instagram ligado", "Pode anunciar", "Conexão"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {((paginas ?? []) as Page[]).map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-3 py-2"><div className="font-medium">{p.name}</div><div className="text-xs text-muted-foreground">{p.fb_page_id}</div></td>
                <td className="px-3 py-2">{p.ig_account_id ? (p.ig_username ? `@${p.ig_username}` : "Sim") : "Não"}</td>
                <td className="px-3 py-2">{p.can_advertise ? "Sim" : "Não"}</td>
                <td className="px-3 py-2">{connName.get(p.connection_id) ?? "—"}</td>
              </tr>
            ))}
            {!paginas?.length && <tr><td colSpan={4} className="px-3 py-4 text-muted-foreground">Nenhuma página.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
