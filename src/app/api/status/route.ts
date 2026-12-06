import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { getProxySettings, pickAnyActiveProxy, type ProxyDbLike } from "@/lib/proxy/resolve";
import { admin } from "@/lib/supabase/admin";
import { checarServico } from "./checar";

// uma checagem por minuto para todo mundo (use cache), não uma por pessoa que abre o menu
async function status() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 300 });
  const sb = admin();
  const banco = async () => !(await sb.from("members").select("user_id", { count: "exact", head: true }).abortSignal(AbortSignal.timeout(5000))).error;
  const settings = await getProxySettings(sb as unknown as ProxyDbLike).catch(() => ({ blockIpLeak: false, requireRemoteDns: true }));
  const proxy = settings.blockIpLeak ? await pickAnyActiveProxy(sb as unknown as ProxyDbLike).catch(() => ({ blocked: "Proteção anti-vazamento ativa." }) as const) : null;
  return checarServico(banco, fetch, new Date(), proxy);
}

export async function GET() {
  await connection(); // não checa no build
  return Response.json(await status(), { headers: { "Cache-Control": "private, max-age=60" } });
}
