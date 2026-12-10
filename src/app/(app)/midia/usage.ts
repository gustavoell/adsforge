import "server-only";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// the reference's "Uso": how many published ads use each media item (one row per ad, cid = media id)
export function countUsage(rows: { cid: string | null }[]): Record<string, number> {
  const o: Record<string, number> = {};
  for (const r of rows) if (r.cid) o[r.cid] = (o[r.cid] ?? 0) + 1;
  return o;
}

// "Enviado em": the oldest upload/import record of each media item
export function firstUploads(rows: { target_id: string; created_at: string }[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (const r of rows) if (!o[r.target_id] || Date.parse(r.created_at) < Date.parse(o[r.target_id])) o[r.target_id] = r.created_at;
  return o;
}

const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

// shortcut: date taken from activity_log because media has no created_at; replace with a column when there is a migration for this group.
// The caller already went through requireMember; the log is read with admin() (its RLS only shows the user's own rows) and only the date leaves.
// Usage comes from the user's client: RLS limits it to the ads of the accounts they can see
export async function uploadsAndUsage(ids: string[]): Promise<{ uploadedAt: Record<string, string>; usage: Record<string, number> }> {
  if (!ids.length) return { uploadedAt: {}, usage: {} };
  const sb = await createClient();
  const groups = chunks(ids, 100);
  const [logs, usages] = await Promise.all([
    Promise.all(groups.map((g) => admin().from("activity_log").select("target_id,created_at").in("action", ["midia.enviar", "midia.importar"]).eq("result", "ok").in("target_id", g))),
    Promise.all(groups.map(async (g) => {
      // PostgREST cuts at ~1000 rows per response: read in pages (up to 20k ads per batch)
      const rows: { cid: string | null }[] = [];
      for (let p = 0; p < 20; p++) {
        const { data } = await sb.from("bulk_items").select("cid:payload->>creativeId").eq("level", "ad").eq("status", "done").in("payload->>creativeId", g).order("id").range(p * 1000, p * 1000 + 999);
        rows.push(...((data ?? []) as unknown as { cid: string | null }[]));
        if ((data?.length ?? 0) < 1000) break;
      }
      return rows;
    })),
  ]);
  return {
    uploadedAt: firstUploads(logs.flatMap((r) => (r.data ?? []) as { target_id: string; created_at: string }[])),
    usage: countUsage(usages.flat()),
  };
}
