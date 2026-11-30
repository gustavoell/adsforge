import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExpandCtx } from "./expand";
import type { BulkConfig } from "./schema";

// contexto do expand lido com a sessão do usuário (RLS decide o que ele enxerga)
export async function loadCtx(sb: SupabaseClient, config: Pick<BulkConfig, "accounts" | "creatives">): Promise<ExpandCtx> {
  const pageIds = [...new Set(config.accounts.map((a) => a.pageId).filter(Boolean))];
  const [{ data: accts }, { data: media }, { data: pages }] = await Promise.all([
    sb.from("ad_accounts").select("id,name,nickname,currency,timezone,fb_account_id").in("id", config.accounts.map((a) => a.adAccountId)),
    sb.from("media").select("id,name").in("id", config.creatives),
    pageIds.length ? sb.from("pages").select("fb_page_id,name").in("fb_page_id", pageIds) : { data: [] },
  ]);
  const ctx: ExpandCtx = {
    accountNames: {}, accountCurrencies: {}, accountTimezones: {}, creativeNames: {}, now: new Date(), accountRealNames: {}, accountNicknames: {}, accountFbIds: {},
    pageNames: Object.fromEntries((pages ?? []).map((p) => [p.fb_page_id, p.name])), // {pagina}
  };
  for (const a of accts ?? []) {
    ctx.accountNames[a.id] = a.nickname || a.name;
    ctx.accountRealNames![a.id] = a.name;
    if (a.nickname) ctx.accountNicknames![a.id] = a.nickname;
    if (a.fb_account_id) ctx.accountFbIds![a.id] = a.fb_account_id;
    if (a.currency) ctx.accountCurrencies[a.id] = a.currency;
    if (a.timezone) ctx.accountTimezones[a.id] = a.timezone;
  }
  // {criativo} sem a extensão, igual à prévia da Nomenclatura (previewVars em steps/nomenclatura.tsx)
  for (const m of media ?? []) ctx.creativeNames[m.id] = m.name.replace(/\.[^.]+$/, "");
  return ctx;
}
