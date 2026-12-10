import type { NextRequest } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { toCsv } from "@/lib/csv";
import { fromQuery, contentDisposition, csvRows, paramsSchema, firstError } from "@/lib/reports";
import { collectReport } from "../../collect";

// CSV of the live preview: fetches from Meta again with the same parameters
export async function GET(req: NextRequest) {
  const me = await requireMember();
  const r = paramsSchema(new Date()).safeParse(fromQuery(Object.fromEntries(req.nextUrl.searchParams)));
  if (!r.success) return new Response(firstError(r.error), { status: 400 });
  const result = await collectReport(r.data, me);
  if (typeof result === "string") return new Response(result, { status: 400 });
  return new Response(toCsv(csvRows(result, r.data.metricas)), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": contentDisposition(r.data.nome), "Cache-Control": "no-store" },
  });
}
