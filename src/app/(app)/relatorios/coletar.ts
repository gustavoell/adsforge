import "server-only";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { agregar, type ContaInsights, type InsRow } from "@/lib/metricas";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged, MetaError } from "@/lib/meta/client";
import { contaDeInsights, contarProducao, somarDias, type ContaRel, type DadosRel, type Parametros } from "@/lib/relatorios";
import { createClient } from "@/lib/supabase/server";
import { wallToIso } from "@/lib/tz";

type Me = Awaited<ReturnType<typeof requireMember>>;
const TZ = "America/Sao_Paulo";

// contas que o membro vê, conectadas e não arquivadas (mesma consulta de /metricas)
export async function contasVisiveis(me: Me): Promise<{ id: string; name: string }[]> {
  const sb = await createClient();
  const { data } = await sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).not("connection_id", "is", null).order("name");
  return (data ?? []).filter((a) => canView(me.role, a.id as string, me.allowedAccountIds)).map((a) => ({ id: a.id as string, name: (a.nickname || a.name) as string }));
}

// Busca na Meta (só no servidor: o token nunca sai daqui) e a produção do AdsForge no período.
// shortcut: o intervalo é calculado no fuso de São Paulo e os dias da Meta seguem o fuso de cada conta; se precisar de exatidão por conta, calcular por fuso.
export async function coletar(p: Parametros, me: Me): Promise<DadosRel | string> {
  const pedidas = new Set(p.contas);
  const alvo = (await contasVisiveis(me)).filter((c) => pedidas.has(c.id));
  if (!alvo.length) return "Nenhuma das contas escolhidas está disponível.";

  const sb = await createClient(); // RLS filtra os itens das contas que o membro vê
  const inicio = wallToIso(`${p.desde}T00:00`, TZ), fim = wallToIso(`${somarDias(p.ate, 1)}T00:00`, TZ);
  const itens: { job_id: string; ad_account_id: string; level: string; status: string }[] = [];
  for (let pg = 0; pg < 50; pg++) {
    const { data, error } = await sb.from("bulk_items").select("job_id,ad_account_id,level,status,bulk_jobs!inner(deleted_at)")
      .is("bulk_jobs.deleted_at", null).in("ad_account_id", alvo.map((c) => c.id)).in("status", ["done", "failed"])
      .gte("started_at", inicio).lt("started_at", fim).order("id").range(pg * 1000, pg * 1000 + 999);
    if (error) return "Falha ao ler os lotes do AdsForge.";
    itens.push(...(data ?? []).map(({ job_id, ad_account_id, level, status }) => ({ job_id, ad_account_id, level, status })));
    if ((data?.length ?? 0) < 1000) break;
  }
  const prod = contarProducao(itens);

  const avisos: string[] = [];
  const contas: ContaRel[] = [];
  const diarios: ContaInsights[] = [];
  const time_range = JSON.stringify({ since: p.desde, until: p.ate });
  await Promise.all(alvo.map(async (c) => {
    const t = await accountToken(c.id, me, false);
    if (typeof t === "string") return void avisos.push(`${c.name}: ${t}`);
    if (!t.currency) return void avisos.push(`${c.name}: moeda da conta desconhecida; sincronize as contas em Perfis Facebook.`);
    const path = `act_${t.fb.replace(/^act_/, "")}/insights`;
    try {
      const [total, dias] = await Promise.all([
        graphPaged<InsRow & { reach?: string }>(t.token, path, { fields: "spend,impressions,clicks,reach,actions", time_range, limit: 10 }, { appSecret: t.appSecret, proxy: t.proxy }),
        graphPaged<InsRow>(t.token, path, { fields: "spend,impressions,clicks,actions", time_range, time_increment: 1, limit: 100 }, { appSecret: t.appSecret, proxy: t.proxy }),
      ]);
      contas.push(contaDeInsights({ id: c.id, nome: c.name, moeda: t.currency }, total[0], prod.porConta.get(c.id) ?? { campanhas: 0, anuncios: 0, falhas: 0 }));
      diarios.push({ currency: t.currency, rows: dias });
    } catch (e) {
      avisos.push(`${c.name}: ${e instanceof MetaError ? (e.kind === "auth" ? "perfil expirado; reconecte em Perfis Facebook." : e.userMessage) : "falha ao buscar na Meta."}`);
    }
  }));
  contas.sort((a, b) => a.nome.localeCompare(b.nome));
  return { contas, dias: agregar(diarios).map((b) => ({ moeda: b.currency, days: b.days })), lotes: prod.lotes, producao: prod.producao, avisos };
}
