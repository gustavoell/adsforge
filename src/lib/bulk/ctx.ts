import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listPagePools } from "@/lib/paginas-pools";
import type { ExpandCtx } from "./expand";
import type { BulkConfig } from "./schema";

// contexto do expand lido com a sessão do usuário (RLS decide o que ele enxerga)
export async function loadCtx(sb: SupabaseClient, config: Pick<BulkConfig, "accounts" | "creatives">): Promise<ExpandCtx> {
  const pageIds = [...new Set(config.accounts.map((a) => a.pageId).filter((x): x is string => !!x))];
  const poolIds = [...new Set(config.accounts.map((a) => a.pagePoolId).filter((x): x is string => !!x))];
  const [{ data: accts }, { data: media }, { data: pages }, pools] = await Promise.all([
    sb.from("ad_accounts").select("id,name,nickname,currency,timezone,fb_account_id,connection_id").in("id", config.accounts.map((a) => a.adAccountId)),
    sb.from("media").select("id,name").in("id", config.creatives),
    pageIds.length ? sb.from("pages").select("fb_page_id,name,connection_id,blacklisted").in("fb_page_id", pageIds) : { data: [] },
    poolIds.length ? listPagePools(sb) : Promise.resolve([]),
  ]);
  const pageRows = (pages ?? []) as { fb_page_id: string; name: string; connection_id?: string | null; blacklisted?: boolean }[];
  const ctx: ExpandCtx = {
    accountNames: {}, accountCurrencies: {}, accountTimezones: {}, creativeNames: {}, now: new Date(),
    accountRealNames: {}, accountNicknames: {}, accountFbIds: {}, accountConnections: {},
    pageNames: Object.fromEntries(pageRows.map((p) => [p.fb_page_id, p.name])), // {pagina}
    blacklistedPages: pageRows.filter((p) => p.blacklisted).map((p) => ({ fbPageId: p.fb_page_id, name: p.name, connectionId: p.connection_id })),
    pagePools: {},
    pagePoolNames: {},
  };
  for (const pool of pools) {
    if (!poolIds.includes(pool.id)) continue;
    ctx.pagePoolNames![pool.id] = pool.name;
    ctx.pagePools![pool.id] = pool.items.map((it) => {
      if (!it.blacklisted && it.canAdvertise) ctx.pageNames![it.fbPageId] = it.name;
      return {
        fbPageId: it.fbPageId,
        name: it.name,
        blacklisted: it.blacklisted,
        canAdvertise: it.canAdvertise,
        connectionId: it.connectionId,
        position: it.position,
        igId: it.igId,
      };
    });
  }
  for (const a of accts ?? []) {
    ctx.accountNames[a.id] = a.nickname || a.name;
    ctx.accountRealNames![a.id] = a.name;
    if (a.nickname) ctx.accountNicknames![a.id] = a.nickname;
    if (a.fb_account_id) ctx.accountFbIds![a.id] = a.fb_account_id;
    if (a.currency) ctx.accountCurrencies[a.id] = a.currency;
    if (a.timezone) ctx.accountTimezones[a.id] = a.timezone;
    ctx.accountConnections![a.id] = (a.connection_id as string | null) ?? null;
  }
  // {criativo} sem a extensão, igual à prévia da Nomenclatura (previewVars em steps/nomenclatura.tsx)
  for (const m of media ?? []) ctx.creativeNames[m.id] = m.name.replace(/\.[^.]+$/, "");
  return ctx;
}
