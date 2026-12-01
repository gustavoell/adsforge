import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { diaSP } from "@/lib/dashboard";
import { intervalo, rotuloPeriodo, statusEfetivo, type StatusId, type TipoId } from "@/lib/relatorios";
import { createClient } from "@/lib/supabase/server";
import { contasVisiveis } from "./coletar";
import { RelatoriosView } from "./relatorios-view";

export const metadata: Metadata = { title: "Relatórios" };
const LIMITE = 200; // shortcut: histórico sem paginação; acima disso, paginar como /historico

export default async function RelatoriosPage() {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sb = await createClient(); // RLS: o membro vê os próprios relatórios; o dono vê todos
  const [contas, { data, count }] = await Promise.all([
    contasVisiveis(me),
    sb.from("relatorios").select("id,nome,tipo,status,desde,ate,created_at", { count: "exact" }).order("created_at", { ascending: false }).limit(LIMITE),
  ]);
  // sem a tabela (migração ainda não aplicada) a consulta falha: histórico vazio e o Gerar abre a prévia ao vivo
  const agora = new Date();
  const historico = (data ?? []).map((r) => ({
    id: r.id as string, nome: r.nome as string, tipo: r.tipo as TipoId,
    status: statusEfetivo(r.status as StatusId, r.created_at as string, agora),
    periodo: rotuloPeriodo(r.desde as string, r.ate as string), criado: diaSP(new Date(r.created_at as string)),
  }));
  return (
    <RelatoriosView
      contas={contas} historico={historico} total={count ?? historico.length} hoje={diaSP(agora)}
      periodos={{ mensal: intervalo("mensal", agora), semanal: intervalo("semanal", agora) }}
    />
  );
}
