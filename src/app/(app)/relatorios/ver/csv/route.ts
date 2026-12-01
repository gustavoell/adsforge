import type { NextRequest } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { toCsv } from "@/lib/csv";
import { deQuery, disposicao, linhasCsv, parametrosSchema, primeiroErro } from "@/lib/relatorios";
import { coletar } from "../../coletar";

// CSV da prévia ao vivo: busca de novo na Meta com os mesmos parâmetros
export async function GET(req: NextRequest) {
  const me = await requireMember();
  const r = parametrosSchema(new Date()).safeParse(deQuery(Object.fromEntries(req.nextUrl.searchParams)));
  if (!r.success) return new Response(primeiroErro(r.error), { status: 400 });
  const dados = await coletar(r.data, me);
  if (typeof dados === "string") return new Response(dados, { status: 400 });
  return new Response(toCsv(linhasCsv(dados, r.data.metricas)), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": disposicao(r.data.nome), "Cache-Control": "no-store" },
  });
}
