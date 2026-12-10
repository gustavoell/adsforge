import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { getProxySettings, pickAnyActiveProxy, type ProxyDbLike } from "@/lib/proxy/resolve";
import { admin } from "@/lib/supabase/admin";
import { checkService } from "./check";

// one check per minute for everyone (use cache), not one per person opening the menu
async function status() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 300 });
  const sb = admin();
  const pingDb = async () => !(await sb.from("members").select("user_id", { count: "exact", head: true }).abortSignal(AbortSignal.timeout(5000))).error;
  const settings = await getProxySettings(sb as unknown as ProxyDbLike).catch(() => ({ blockIpLeak: false, requireRemoteDns: true }));
  const proxy = settings.blockIpLeak ? await pickAnyActiveProxy(sb as unknown as ProxyDbLike).catch(() => ({ blocked: "Proteção anti-vazamento ativa." }) as const) : null;
  return checkService(pingDb, fetch, new Date(), proxy);
}

export async function GET() {
  await connection(); // don't check during the build
  return Response.json(await status(), { headers: { "Cache-Control": "private, max-age=60" } });
}
