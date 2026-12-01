"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { paraQuery, parametrosSchema, primeiroErro } from "@/lib/relatorios";
import { createClient } from "@/lib/supabase/server";
import { coletar } from "./coletar";

type Res = { ok: true; url: string } | { ok: false; error: string };
// tabela `relatorios` ainda não criada (migração pendente): o PostgREST responde PGRST205 (ou 42P01 do Postgres)
const SEM_TABELA = new Set(["PGRST205", "42P01"]);

export async function gerarRelatorio(input: unknown): Promise<Res> {
  const me = await requireMember();
  const r = parametrosSchema(new Date()).safeParse(input);
  if (!r.success) return { ok: false, error: primeiroErro(r.error) };
  const p = r.data;
  const sb = await createClient();
  const { data: row, error } = await sb.from("relatorios")
    .insert({ nome: p.nome, tipo: p.tipo, status: "processando", desde: p.desde, ate: p.ate, contas: p.contas, metricas: p.metricas })
    .select("id").single();
  if (error) return SEM_TABELA.has(error.code) ? { ok: true, url: `/relatorios/ver?${paraQuery(p)}` } : { ok: false, error: "Não foi possível salvar o relatório." };

  const dados = await coletar(p, me).catch((e) => { console.error("gerarRelatorio:", e); return "Falha ao gerar o relatório."; });
  const fim = typeof dados === "string" ? { status: "erro", erro: dados } : { status: "pronto", dados };
  const { error: e2 } = await sb.from("relatorios").update(fim).eq("id", row.id);
  if (e2) console.error("gerarRelatorio:", e2.message); // fica "processando" e vira erro sozinho em 10 min (statusEfetivo)
  await logActivity({ action: "relatorio.gerar", targetType: "relatorio", targetId: row.id, result: fim.status === "pronto" ? "ok" : "erro", detail: { nome: p.nome } });
  revalidatePath("/relatorios");
  return { ok: true, url: `/relatorios/${row.id}` };
}

export async function excluirRelatorio(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireMember();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Relatório inválido." };
  const sb = await createClient(); // RLS: só o autor ou o dono apagam
  const { data, error } = await sb.from("relatorios").delete().eq("id", id).select("id,nome");
  if (error || !data?.length) return { ok: false, error: "Não foi possível excluir o relatório." };
  await logActivity({ action: "relatorio.excluir", targetType: "relatorio", targetId: id, result: "ok", detail: { nome: data[0].nome } });
  revalidatePath("/relatorios");
  return { ok: true };
}
