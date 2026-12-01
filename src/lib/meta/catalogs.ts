import "server-only";
import { decrypt } from "@/lib/crypto";
import { admin } from "@/lib/supabase/admin";
import { appSecretOf } from "./app-secret";
import type { Catalogo } from "./catalog-rules";
import { graph, graphPaged, MetaError } from "./client";

export const MAX_BMS = 30; // shortcut: uma chamada de catálogos por BM; acima disso, filtre por BM na Meta

export type ConnAuth = { id: string; kind: string; name: string; businessId: string | null; token: string; appSecret: string | undefined };

// token da conexão (só no servidor); null = conexão não existe neste app ou segredo ilegível
export async function connectionAuth(id: string): Promise<ConnAuth | null> {
  const { data: c } = await admin().from("connections").select("id,kind,name,fb_business_id,token_enc,app_secret_enc,app_id").eq("id", id).maybeSingle();
  if (!c) return null;
  try {
    return { id: c.id, kind: c.kind, name: c.name, businessId: c.fb_business_id, token: decrypt(c.token_enc), appSecret: appSecretOf(c) };
  } catch {
    return null;
  }
}

// usuário do sistema: as BMs gravadas na sincronização (o nome da conexão agora é um apelido)
export async function listBusinesses(a: ConnAuth): Promise<{ id: string; name: string }[]> {
  if (a.kind === "system_user") {
    const { data } = await admin().from("businesses").select("fb_business_id,name").eq("connection_id", a.id);
    const bms = (data ?? []).map((b) => ({ id: b.fb_business_id as string, name: b.name as string }));
    return bms.length ? bms.slice(0, MAX_BMS) : a.businessId ? [{ id: a.businessId, name: a.name }] : [];
  }
  const bms = await graphPaged<{ id: string; name: string }>(a.token, "me/businesses", { fields: "id,name", limit: 100 }, { appSecret: a.appSecret });
  return bms.slice(0, MAX_BMS);
}

type Raw = { id: string; name?: string; product_count?: number; external_event_sources?: { data?: { id: string; name?: string }[] } };

// pixels conectados vêm de external_event_sources; se a Meta recusar o campo, busca sem ele
export async function listCatalogs(a: ConnAuth, bm: { id: string; name: string }): Promise<Catalogo[]> {
  const get = (fields: string) => graphPaged<Raw>(a.token, `${bm.id}/owned_product_catalogs`, { fields, limit: 100 }, { appSecret: a.appSecret });
  let raw: Raw[];
  let comPixels = true;
  try {
    raw = await get("id,name,product_count,external_event_sources{id,name}");
  } catch (e) {
    if (!(e instanceof MetaError && e.kind === "invalid")) throw e;
    comPixels = false;
    raw = await get("id,name,product_count");
  }
  return raw.map((c) => ({
    id: c.id, name: c.name ?? c.id, bmId: bm.id, bmName: bm.name, products: c.product_count ?? null,
    ...(comPixels ? { pixels: (c.external_event_sources?.data ?? []).map((p) => ({ id: p.id, name: p.name ?? p.id })) } : {}),
  }));
}

export async function createCatalog(a: ConnAuth, businessId: string, name: string): Promise<string> {
  const r = await graph<{ id: string }>(a.token, `${businessId}/owned_product_catalogs`, { method: "POST", params: { name }, appSecret: a.appSecret });
  return r.id;
}
