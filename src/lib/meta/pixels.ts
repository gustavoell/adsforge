import "server-only";
import { createClient } from "@/lib/supabase/server";
import { connectionAuth, type ConnAuth } from "./catalogs";
import { graph } from "./client";

// token of a connection that can see the pixel (through the app's accounts where it shows up); null = pixel outside the app
export async function pixelAuth(pixelId: string): Promise<ConnAuth | null> {
  const sb = await createClient();
  const { data: px } = await sb.from("pixels").select("ad_account_id").eq("fb_pixel_id", pixelId);
  if (!px?.length) return null;
  const { data: accounts } = await sb.from("ad_accounts").select("connection_id").in("id", px.map((p) => p.ad_account_id as string));
  for (const id of new Set((accounts ?? []).map((c) => c.connection_id as string | null).filter(Boolean))) {
    const a = await connectionAuth(id!);
    if (a) return a;
  }
  return null;
}

// batch read (?ids=), 50 per call; one inaccessible id fails the whole batch, so the caller treats it as "no data"
export async function graphIds<T>(a: ConnAuth, ids: string[], fields: string): Promise<Record<string, T>> {
  const out: Record<string, T> = {};
  for (let i = 0; i < ids.length; i += 50) {
    Object.assign(out, await graph<Record<string, T>>(a.token, "", { params: { ids: ids.slice(i, i + 50).join(","), fields }, appSecret: a.appSecret, proxy: a.proxy }));
  }
  return out;
}

export async function ownerBusiness(a: ConnAuth, pixelId: string): Promise<string | null> {
  const r = await graph<{ owner_business?: { id: string } }>(a.token, pixelId, { params: { fields: "owner_business" }, appSecret: a.appSecret, proxy: a.proxy });
  return r.owner_business?.id ?? null;
}

const post = (a: ConnAuth, path: string, params: Record<string, unknown>) => graph(a.token, path, { method: "POST", params, appSecret: a.appSecret, proxy: a.proxy });

export const shareWithAccount = (a: ConnAuth, pixelId: string, business: string, accountId: string) =>
  post(a, `${pixelId}/shared_accounts`, { account_id: accountId, business });
export const shareWithAgency = (a: ConnAuth, pixelId: string, business: string, agencyId: string) =>
  post(a, `${pixelId}/shared_agencies`, { agency_id: agencyId, business });
export const connectToCatalog = (a: ConnAuth, pixelId: string, catalogId: string) =>
  post(a, `${catalogId}/external_event_sources`, { external_event_sources: [pixelId] });
