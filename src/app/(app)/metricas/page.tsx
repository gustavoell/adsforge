import type { Metadata } from "next";
import { connection } from "next/server";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { agregar, type ContaInsights, type InsRow } from "@/lib/metricas";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged, MetaError } from "@/lib/meta/client";
import { PERIODS, periodPreset, type Period } from "@/lib/meta/manage";
import { createClient } from "@/lib/supabase/server";
import { MetricasView } from "./metricas-view";

export const metadata: Metadata = { title: "Métricas" };

const MAX_ACCOUNTS = 15; // shortcut: uma chamada de insights por conta; acima disso, escolha menos contas

export default async function MetricasPage({ searchParams }: { searchParams: Promise<{ contas?: string; periodo?: string }> }) {
  await connection(); // dados por requisição
  const sp = await searchParams;
  const periodo: Period = sp.periodo && sp.periodo in PERIODS ? (sp.periodo as Period) : "7d";
  const me = await requireMember();
  const sb = await createClient(); // RLS: só as contas que o membro pode ver
  const { data: accts } = await sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).not("connection_id", "is", null).order("name");
  const contas = (accts ?? []).map((a) => ({ id: a.id as string, name: (a.nickname || a.name) as string }));
  const pedidas = new Set((sp.contas ?? "").split(",").filter(Boolean));
  const alvo = contas.filter((c) => pedidas.has(c.id) && canView(me.role, c.id, me.allowedAccountIds)).slice(0, MAX_ACCOUNTS);

  const errors: string[] = [];
  const dados: ContaInsights[] = [];
  await Promise.all(alvo.map(async (c) => {
    const t = await accountToken(c.id, me, false);
    if (typeof t === "string") return void errors.push(`${c.name}: ${t}`);
    if (!t.currency) return void errors.push(`${c.name}: moeda da conta desconhecida; sincronize as contas em Perfis Facebook.`);
    try {
      const rows = await graphPaged<InsRow>(t.token, `act_${t.fb.replace(/^act_/, "")}/insights`, {
        fields: "spend,impressions,clicks,actions", time_increment: 1, date_preset: periodPreset(periodo), limit: 100,
      }, { appSecret: t.appSecret, proxy: t.proxy });
      dados.push({ currency: t.currency, rows });
    } catch (e) {
      errors.push(`${c.name}: ${e instanceof MetaError ? (e.kind === "auth" ? "perfil expirado; reconecte em Perfis Facebook." : e.userMessage) : "falha ao buscar na Meta."}`);
    }
  }));

  return <MetricasView contas={contas} selecionadas={alvo.map((c) => c.id)} periodo={periodo} blocos={agregar(dados)} errors={errors} limitado={pedidas.size > MAX_ACCOUNTS} />;
}
