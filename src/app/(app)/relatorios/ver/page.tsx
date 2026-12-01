import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { deQuery, paraQuery, parametrosSchema, primeiroErro } from "@/lib/relatorios";
import { coletar } from "../coletar";
import { RelatorioView } from "../relatorio-view";

export const metadata: Metadata = { title: "Relatório" };

// prévia ao vivo (sem gravar): usada enquanto a tabela `relatorios` não existe
export default async function VerRelatorioPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const me = await requireMember();
  const r = parametrosSchema(new Date()).safeParse(deQuery(await searchParams));
  if (!r.success) return <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{primeiroErro(r.error)}</p>;
  const p = r.data;
  const dados = await coletar(p, me);
  const erro = typeof dados === "string";
  return (
    <RelatorioView
      nome={p.nome} tipo={p.tipo} status={erro ? "erro" : "pronto"} desde={p.desde} ate={p.ate} metricas={p.metricas}
      dados={erro ? null : dados} erro={erro ? dados : null} csvHref={`/relatorios/ver/csv?${paraQuery(p)}`}
    />
  );
}
