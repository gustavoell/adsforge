import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { admin } from "@/lib/supabase/admin";
import { checarServico } from "./checar";

// uma checagem por minuto para todo mundo (use cache), não uma por pessoa que abre o menu
async function status() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 300 });
  const banco = async () => !(await admin().from("members").select("user_id", { count: "exact", head: true }).abortSignal(AbortSignal.timeout(5000))).error;
  return checarServico(banco);
}

export async function GET() {
  await connection(); // não checa no build
  return Response.json(await status(), { headers: { "Cache-Control": "private, max-age=60" } });
}
