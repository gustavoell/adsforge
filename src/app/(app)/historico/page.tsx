import { connection } from "next/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import { actionLabel, TIPOS, tipoLabel } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";
import { Select } from "@/components/app/select";

const PAGE = 50;
const sel = "h-8 rounded-lg border bg-background px-2 text-sm";

export default async function HistoricoPage({ searchParams }: { searchParams: Promise<{ q?: string; tipo?: string; membro?: string; p?: string }> }) {
  await connection(); // dados por requisição
  const sp = await searchParams;
  const me = await requireMember();
  const sb = await createClient();
  const page = Math.max(1, Math.floor(Number(sp.p)) || 1);
  // sem vírgula/parênteses/curingas: o texto entra num filtro .or() do PostgREST
  const q = (sp.q ?? "").replace(/[,()%*\\]/g, " ").trim().slice(0, 60);

  let query = sb.from("activity_log").select("id,user_id,actor_name,action,target_type,target_id,result,detail,created_at", { count: "exact" }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (q) query = query.or(`action.ilike.%${q}%,target_id.ilike.%${q}%,target_type.ilike.%${q}%`);
  if (sp.tipo && sp.tipo in TIPOS) query = query.eq("target_type", sp.tipo);
  if (sp.membro && /^[0-9a-f-]{36}$/i.test(sp.membro)) query = query.eq("user_id", sp.membro);
  const [{ data, count }, { data: membros }] = await Promise.all([query, sb.from("members").select("user_id,name").order("name")]); // RLS: não-dono só vê a si mesmo
  const nome = new Map((membros ?? []).map((m) => [m.user_id as string, m.name as string]));
  const paginas = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => `/historico?${new URLSearchParams({ ...(q ? { q } : {}), ...(sp.tipo ? { tipo: sp.tipo } : {}), ...(sp.membro ? { membro: sp.membro } : {}), p: String(p) })}`;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Histórico</h1>
      <form className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar ação ou id" className={`${sel} w-56`} />
        <Select name="tipo" defaultValue={sp.tipo ?? ""} className={sel} aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        {me.role === "dono" && (
          <Select name="membro" defaultValue={sp.membro ?? ""} className={sel} aria-label="Membro">
            <option value="">Todos os membros</option>
            {(membros ?? []).map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
          </Select>
        )}
        <Button type="submit" variant="outline">Filtrar</Button>
      </form>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr><th className="px-3 py-2">Quando</th><th className="px-3 py-2">Membro</th><th className="px-3 py-2">Ação</th><th className="px-3 py-2">Alvo</th><th className="px-3 py-2">Resultado</th><th className="px-3 py-2">Detalhe</th></tr>
          </thead>
          <tbody>
            {(data ?? []).map((r) => (
              <tr key={r.id} className="border-t align-top">
                <td className="whitespace-nowrap px-3 py-2">{new Date(r.created_at).toLocaleString("pt-BR")}</td>
                <td className="px-3 py-2">{(r.user_id && nome.get(r.user_id)) || r.actor_name || "—"}</td>
                <td className="px-3 py-2">{actionLabel(r.action)}</td>
                <td className="px-3 py-2">{tipoLabel(r.target_type)}{r.target_id ? <span className="block max-w-40 truncate text-xs text-muted-foreground">{r.target_id}</span> : null}</td>
                <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${r.result === "erro" ? "bg-destructive/10 text-destructive" : "bg-muted"}`}>{r.result === "erro" ? "Erro" : "Ok"}</span></td>
                <td className="max-w-xs break-words px-3 py-2 text-xs text-muted-foreground">{r.detail ? JSON.stringify(r.detail).slice(0, 200) : ""}</td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={6} className="px-3 py-4 text-muted-foreground">Nada encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Página {page} de {paginas} · {count ?? 0} registros</span>
        <span className="flex gap-3">
          {page > 1 && <Link href={link(page - 1)} className="text-primary hover:underline">Anterior</Link>}
          {page < paginas && <Link href={link(page + 1)} className="text-primary hover:underline">Próxima</Link>}
        </span>
      </div>
    </div>
  );
}
