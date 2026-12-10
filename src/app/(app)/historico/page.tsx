import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import { actionLabel, ACTIONS, detailText, TARGET_TYPES, targetTypeLabel } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";
import { Select } from "@/components/app/select";

export const metadata: Metadata = { title: "Histórico" };

const PAGE = 50;
const selectClass = "h-8 rounded-lg border bg-background px-2 text-sm";

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ q?: string; tipo?: string; membro?: string; p?: string }> }) {
  await connection(); // per-request data
  const sp = await searchParams;
  const me = await requireMember();
  const sb = await createClient();
  const page = Math.max(1, Math.floor(Number(sp.p)) || 1);
  // no commas/parentheses/wildcards: the text goes into a PostgREST .or() filter
  const q = (sp.q ?? "").replace(/[,()%*\\]/g, " ").trim().slice(0, 60);

  let query = sb.from("activity_log").select("id,user_id,actor_name,action,target_type,target_id,result,detail,created_at", { count: "exact" }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  // the search also matches the text the screen shows ("publicado" finds lote.publicar; "lote" finds bulk_job)
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const matchingKeys = (m: Record<string, string>) => Object.keys(m).filter((k) => norm(m[k]).includes(norm(q))).map((k) => `"${k}"`).join(",");
  const [actions, types] = [matchingKeys(ACTIONS), matchingKeys(TARGET_TYPES)];
  if (q) query = query.or([`action.ilike.%${q}%`, `target_id.ilike.%${q}%`, `target_type.ilike.%${q}%`, ...(actions ? [`action.in.(${actions})`] : []), ...(types ? [`target_type.in.(${types})`] : [])].join(","));
  if (sp.tipo && sp.tipo in TARGET_TYPES) query = query.eq("target_type", sp.tipo);
  if (sp.membro && /^[0-9a-f-]{36}$/i.test(sp.membro)) query = query.eq("user_id", sp.membro);
  const [{ data, count }, { data: members }] = await Promise.all([query, sb.from("members").select("user_id,name").order("name")]); // RLS: non-owners only see themselves
  const nameById = new Map((members ?? []).map((m) => [m.user_id as string, m.name as string]));
  // Target: job name (the most common case) or the name stored in the detail, instead of the id
  const jobIds = [...new Set((data ?? []).filter((r) => r.target_type === "bulk_job" && /^[0-9a-f-]{36}$/i.test(r.target_id ?? "")).map((r) => r.target_id as string))];
  const { data: jobs } = jobIds.length ? await sb.from("bulk_jobs").select("id,name").in("id", jobIds) : { data: [] };
  const jobNames = new Map((jobs ?? []).map((j) => [j.id as string, j.name as string]));
  const targetName = (r: { target_type: string | null; target_id: string | null; detail: unknown }) => {
    const d = (r.detail ?? {}) as { name?: unknown; nome?: unknown };
    return (r.target_id && jobNames.get(r.target_id)) || (typeof d.name === "string" && d.name) || (typeof d.nome === "string" && d.nome) || null;
  };
  const pageCount = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => `/historico?${new URLSearchParams({ ...(q ? { q } : {}), ...(sp.tipo ? { tipo: sp.tipo } : {}), ...(sp.membro ? { membro: sp.membro } : {}), p: String(p) })}`;

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Histórico</h1>
      <form className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar ação, tipo ou id" className={`${selectClass} w-56`} />
        <Select name="tipo" defaultValue={sp.tipo ?? ""} className={selectClass} aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {Object.entries(TARGET_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        {me.role === "dono" && (
          <Select name="membro" defaultValue={sp.membro ?? ""} className={selectClass} aria-label="Membro">
            <option value="">Todos os membros</option>
            {(members ?? []).map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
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
                <td className="px-3 py-2">{(r.user_id && nameById.get(r.user_id)) || r.actor_name || "—"}</td>
                <td className="px-3 py-2">{actionLabel(r.action, r.result)}</td>
                <td className="px-3 py-2" title={r.target_id ?? undefined}>{targetTypeLabel(r.target_type)}{targetName(r) ? <span className="block max-w-40 truncate text-xs text-muted-foreground">{targetName(r)}</span> : null}</td>
                <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${r.result === "erro" ? "bg-destructive/10 text-destructive" : "bg-muted"}`}>{r.result === "erro" ? "Erro" : "Ok"}</span></td>
                <td className="max-w-xs break-words px-3 py-2 text-xs text-muted-foreground">{detailText(r.detail).slice(0, 200)}</td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={6} className="px-3 py-4 text-muted-foreground">Nada encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Página {page} de {pageCount} · {count ?? 0} registros</span>
        <span className="flex gap-3">
          {page > 1 && <Link href={link(page - 1)} className="text-primary hover:underline">Anterior</Link>}
          {page < pageCount && <Link href={link(page + 1)} className="text-primary hover:underline">Próxima</Link>}
        </span>
      </div>
    </div>
  );
}
