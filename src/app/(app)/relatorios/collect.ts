import "server-only";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { aggregate, type AccountInsights, type InsRow } from "@/lib/metrics";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged, MetaError } from "@/lib/meta/client";
import { accountFromInsights, countProduction, addDays, type ReportAccount, type ReportData, type ReportParams } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { wallToIso } from "@/lib/tz";

type Me = Awaited<ReturnType<typeof requireMember>>;
const TZ = "America/Sao_Paulo";

// accounts the member can see, connected and not archived (same query as /metricas)
export async function visibleAccounts(me: Me): Promise<{ id: string; name: string }[]> {
  const sb = await createClient();
  const { data } = await sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).not("connection_id", "is", null).order("name");
  return (data ?? []).filter((a) => canView(me.role, a.id as string, me.allowedAccountIds)).map((a) => ({ id: a.id as string, name: (a.nickname || a.name) as string }));
}

// Fetches from Meta (server only: the token never leaves here) and AdsForge's output for the period.
// shortcut: the range is computed in the São Paulo time zone and Meta's days follow each account's time zone; if per-account accuracy is needed, compute per time zone.
export async function collectReport(p: ReportParams, me: Me): Promise<ReportData | string> {
  const requested = new Set(p.contas);
  const targets = (await visibleAccounts(me)).filter((c) => requested.has(c.id));
  if (!targets.length) return "Nenhuma das contas escolhidas está disponível.";

  const sb = await createClient(); // RLS filters the items of the accounts the member can see
  const start = wallToIso(`${p.desde}T00:00`, TZ), end = wallToIso(`${addDays(p.ate, 1)}T00:00`, TZ);
  const items: { job_id: string; ad_account_id: string; level: string; status: string }[] = [];
  for (let pg = 0; pg < 50; pg++) {
    const { data, error } = await sb.from("bulk_items").select("job_id,ad_account_id,level,status,bulk_jobs!inner(deleted_at)")
      .is("bulk_jobs.deleted_at", null).in("ad_account_id", targets.map((c) => c.id)).in("status", ["done", "failed"])
      .gte("started_at", start).lt("started_at", end).order("id").range(pg * 1000, pg * 1000 + 999);
    if (error) return "Falha ao ler os lotes do AdsForge.";
    items.push(...(data ?? []).map(({ job_id, ad_account_id, level, status }) => ({ job_id, ad_account_id, level, status })));
    if ((data?.length ?? 0) < 1000) break;
  }
  const prod = countProduction(items);

  const warnings: string[] = [];
  const accounts: ReportAccount[] = [];
  const daily: AccountInsights[] = [];
  const time_range = JSON.stringify({ since: p.desde, until: p.ate });
  await Promise.all(targets.map(async (c) => {
    const t = await accountToken(c.id, me, false);
    if (typeof t === "string") return void warnings.push(`${c.name}: ${t}`);
    if (!t.currency) return void warnings.push(`${c.name}: moeda da conta desconhecida; sincronize as contas em Perfis Facebook.`);
    const path = `act_${t.fb.replace(/^act_/, "")}/insights`;
    try {
      const [total, dailyRows] = await Promise.all([
        graphPaged<InsRow & { reach?: string }>(t.token, path, { fields: "spend,impressions,clicks,reach,actions", time_range, limit: 10 }, { appSecret: t.appSecret, proxy: t.proxy }),
        graphPaged<InsRow>(t.token, path, { fields: "spend,impressions,clicks,actions", time_range, time_increment: 1, limit: 100 }, { appSecret: t.appSecret, proxy: t.proxy }),
      ]);
      accounts.push(accountFromInsights({ id: c.id, nome: c.name, moeda: t.currency }, total[0], prod.porConta.get(c.id) ?? { campanhas: 0, anuncios: 0, falhas: 0 }));
      daily.push({ currency: t.currency, rows: dailyRows });
    } catch (e) {
      warnings.push(`${c.name}: ${e instanceof MetaError ? (e.kind === "auth" ? "perfil expirado; reconecte em Perfis Facebook." : e.userMessage) : "falha ao buscar na Meta."}`);
    }
  }));
  accounts.sort((a, b) => a.nome.localeCompare(b.nome));
  return { contas: accounts, dias: aggregate(daily).map((b) => ({ moeda: b.currency, days: b.days })), lotes: prod.lotes, producao: prod.producao, avisos: warnings };
}
