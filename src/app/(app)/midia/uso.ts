import "server-only";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// "Uso" da referência: quantos anúncios publicados usam cada mídia (uma linha por anúncio, cid = id da mídia)
export function contarUso(rows: { cid: string | null }[]): Record<string, number> {
  const o: Record<string, number> = {};
  for (const r of rows) if (r.cid) o[r.cid] = (o[r.cid] ?? 0) + 1;
  return o;
}

// "Enviado em": o registro de envio/importação mais antigo de cada mídia
export function primeiroEnvio(rows: { target_id: string; created_at: string }[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (const r of rows) if (!o[r.target_id] || Date.parse(r.created_at) < Date.parse(o[r.target_id])) o[r.target_id] = r.created_at;
  return o;
}

const lotes = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

// shortcut: data tirada do activity_log porque media não tem created_at; trocar por coluna quando houver migração do grupo.
// Quem chama já passou por requireMember; o log é lido com admin() (o RLS dele só mostra o próprio usuário) e só sai a data.
// O uso vem com o cliente do usuário: o RLS limita aos anúncios das contas que ele vê
export async function envioEUso(ids: string[]): Promise<{ envio: Record<string, string>; uso: Record<string, number> }> {
  if (!ids.length) return { envio: {}, uso: {} };
  const sb = await createClient();
  const grupos = lotes(ids, 100);
  const [logs, usos] = await Promise.all([
    Promise.all(grupos.map((g) => admin().from("activity_log").select("target_id,created_at").in("action", ["midia.enviar", "midia.importar"]).eq("result", "ok").in("target_id", g))),
    Promise.all(grupos.map(async (g) => {
      // o PostgREST corta em ~1000 linhas por resposta: lê em páginas (até 20 mil anúncios por lote)
      const linhas: { cid: string | null }[] = [];
      for (let p = 0; p < 20; p++) {
        const { data } = await sb.from("bulk_items").select("cid:payload->>creativeId").eq("level", "ad").eq("status", "done").in("payload->>creativeId", g).order("id").range(p * 1000, p * 1000 + 999);
        linhas.push(...((data ?? []) as unknown as { cid: string | null }[]));
        if ((data?.length ?? 0) < 1000) break;
      }
      return linhas;
    })),
  ]);
  return {
    envio: primeiroEnvio(logs.flatMap((r) => (r.data ?? []) as { target_id: string; created_at: string }[])),
    uso: contarUso(usos.flat()),
  };
}
