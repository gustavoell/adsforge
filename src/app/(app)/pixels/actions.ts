"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { catalogErrorMessage, type CatalogListItem } from "@/lib/meta/catalog-rules";
import { connectionAuth, listBusinesses, listCatalogs, type ConnAuth } from "@/lib/meta/catalogs";
import { graphPaged } from "@/lib/meta/client";
import { connectToCatalog, graphIds, ownerBusiness, pixelAuth, shareWithAccount, shareWithAgency } from "@/lib/meta/pixels";
import { createClient } from "@/lib/supabase/server";
import { mergeCatalogs, pixelErrorMessage, pixelState, type PixelCatalog, type ResultItem } from "./pixel-rules";

export type PixelResult = { ok: true; items: ResultItem[] } | { ok: false; error: string };
type TargetKind = "contas" | "bm" | "catalogos";

const ID = z.string().regex(/^\d{1,25}$/);
const MAX_TARGETS = 50; // shortcut: synchronous execution; beyond this, split into several rounds

// owner only; the pixel must be in some app account and have a usable connection
async function prepare(pixelId: unknown): Promise<{ a: ConnAuth; pixelId: string } | string> {
  const me = await requireMember();
  if (me.role !== "dono") return "Só o dono pode compartilhar pixels.";
  const p = ID.safeParse(pixelId);
  if (!p.success) return "Pixel inválido.";
  const a = await pixelAuth(p.data);
  if (!a) return "Este pixel não está no app ou o perfil dele não pode ser usado.";
  return { a, pixelId: p.data };
}

const log = (kind: TargetKind, pixelId: string, items: ResultItem[], error?: string) =>
  logActivity({
    action: "pixel.compartilhar", targetType: "pixel", targetId: pixelId, result: !error && items.every((i) => i.ok) ? "ok" : "erro",
    detail: { tipo: kind, ok: items.filter((i) => i.ok).length, erro: items.filter((i) => !i.ok).length, itens: items, ...(error ? { falha: error } : {}) },
  });

// runs one by one (Meta has no batch for these edges) and records a summary row
async function runEach(kind: TargetKind, pixelId: string, targets: string[], fn: (target: string) => Promise<unknown>): Promise<PixelResult> {
  const items: ResultItem[] = [];
  for (const target of targets) {
    try {
      await fn(target);
      items.push({ alvo: target, ok: true });
    } catch (e) {
      items.push({ alvo: target, ok: false, erro: pixelErrorMessage(e) });
    }
  }
  await log(kind, pixelId, items);
  return { ok: true, items };
}

// BM that owns the pixel: the sharing edges require the business parameter
async function ownerBm(kind: TargetKind, a: ConnAuth, pixelId: string): Promise<string | { error: string }> {
  let bm: string | null;
  try {
    bm = await ownerBusiness(a, pixelId);
  } catch (e) {
    const error = pixelErrorMessage(e);
    await log(kind, pixelId, [], error);
    return { error };
  }
  if (bm) return bm;
  const error = "Este pixel não pertence a uma BM; compartilhe pelo Gerenciador de Eventos.";
  await log(kind, pixelId, [], error);
  return { error };
}

export async function shareWithAccounts(input: { pixelId: string; accounts: string[] }): Promise<PixelResult> {
  const ctx = await prepare(input?.pixelId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const p = z.array(ID).min(1).max(MAX_TARGETS).safeParse(input.accounts);
  if (!p.success) return { ok: false, error: `Escolha de 1 a ${MAX_TARGETS} contas.` };
  const accounts = [...new Set(p.data)];
  // only ad accounts that exist in the app
  const { data } = await (await createClient()).from("ad_accounts").select("fb_account_id").in("fb_account_id", accounts.map((c) => `act_${c}`));
  if ((data ?? []).length !== accounts.length) return { ok: false, error: "Alguma conta escolhida não está no app." };
  const bm = await ownerBm("contas", ctx.a, ctx.pixelId);
  if (typeof bm !== "string") return { ok: false, error: bm.error };
  return runEach("contas", ctx.pixelId, accounts, (c) => shareWithAccount(ctx.a, ctx.pixelId, bm, c));
}

export async function shareWithBm(input: { pixelId: string; bmId: string }): Promise<PixelResult> {
  const ctx = await prepare(input?.pixelId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const p = ID.safeParse(input.bmId?.trim());
  if (!p.success) return { ok: false, error: "Informe o ID numérico da BM parceira." };
  const bm = await ownerBm("bm", ctx.a, ctx.pixelId);
  if (typeof bm !== "string") return { ok: false, error: bm.error };
  if (bm === p.data) return { ok: false, error: "Esta já é a BM dona do pixel." };
  return runEach("bm", ctx.pixelId, [p.data], (agency) => shareWithAgency(ctx.a, ctx.pixelId, bm, agency));
}

export async function shareWithCatalogs(input: { pixelId: string; catalogs: string[] }): Promise<PixelResult> {
  const ctx = await prepare(input?.pixelId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const p = z.array(ID).min(1).max(MAX_TARGETS).safeParse(input.catalogs);
  if (!p.success) return { ok: false, error: `Escolha de 1 a ${MAX_TARGETS} catálogos.` };
  return runEach("catalogos", ctx.pixelId, [...new Set(p.data)], (c) => connectToCatalog(ctx.a, ctx.pixelId, c));
}

// catalogs of the BMs of the pixel's profile; an error in one BM becomes a warning and doesn't take down the others
export async function pixelCatalogs(pixelId: string): Promise<{ ok: true; catalogs: CatalogListItem[]; warnings: string[] } | { ok: false; error: string }> {
  const ctx = await prepare(pixelId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const warnings: string[] = [];
  const catalogs: CatalogListItem[] = [];
  let bms: { id: string; name: string }[] = [];
  try {
    bms = await listBusinesses(ctx.a);
  } catch (e) {
    return { ok: false, error: catalogErrorMessage(e) };
  }
  await Promise.all(bms.map((b) => listCatalogs(ctx.a, b).then((c) => void catalogs.push(...c), (e) => void warnings.push(`${b.name}: ${catalogErrorMessage(e)}`))));
  catalogs.sort((x, y) => x.name.localeCompare(y.name));
  return { ok: true, catalogs, warnings };
}

// Catalogs tab: catalogs of the BMs of each app profile (any member reads; connections RLS), read from Meta and not stored.
// bms = BMs some profile can see ("Você pode compartilhar por ela"; the admin role isn't checked)
export async function profileCatalogs(): Promise<{ ok: true; catalogs: PixelCatalog[]; bms: string[]; failures: string[] } | { ok: false; error: string }> {
  await requireMember();
  const { data } = await (await createClient()).from("connections").select("id,name").order("name");
  const failures: string[] = [];
  const bms = new Set<string>();
  const lists = await Promise.all((data ?? []).map(async (c): Promise<PixelCatalog[]> => {
    const a = await connectionAuth(c.id as string);
    if (!a) { failures.push(`${c.name}: não foi possível usar este perfil.`); return []; }
    let profileBms: { id: string; name: string }[];
    try {
      profileBms = await listBusinesses(a);
    } catch (e) {
      failures.push(`${c.name}: ${catalogErrorMessage(e)}`);
      return [];
    }
    for (const b of profileBms) bms.add(b.id);
    const out: PixelCatalog[] = [];
    await Promise.all(profileBms.map((b) => listCatalogs(a, b).then((cs) => void out.push(...cs), (e) => void failures.push(`${b.name}: ${catalogErrorMessage(e)}`))));
    // Meta rejected external_event_sources in the list: read the pixels catalog by catalog; on failure, no pixels are read ("—")
    await Promise.all(out.filter((x) => !x.pixels).map((x) =>
      graphPaged<{ id: string; name?: string }>(a.token, `${x.id}/external_event_sources`, { fields: "id,name", limit: 100 }, { appSecret: a.appSecret, proxy: a.proxy })
        .then((ps) => { x.pixels = ps.map((p) => ({ id: p.id, name: p.name ?? p.id })); }, () => {})));
    // state and owner BM of the linked pixels; if the read fails, they go without that data
    const ids = [...new Set(out.flatMap((x) => x.pixels?.map((p) => p.id) ?? []))];
    const info = ids.length ? await graphIds<{ last_fired_time?: string; is_unavailable?: boolean; owner_business?: { id: string; name: string } }>(a, ids, "last_fired_time,is_unavailable,owner_business{id,name}").catch(() => ({})) : {};
    const now = Date.now();
    return out.map((x) => ({
      ...x,
      pixels: x.pixels?.map((p) => {
        const v = (info as Record<string, { last_fired_time?: string; is_unavailable?: boolean; owner_business?: { id: string; name: string } }>)[p.id];
        return v ? { ...p, state: pixelState(v.last_fired_time, now, !!v.is_unavailable), owner: v.owner_business ?? null } : p;
      }),
    }));
  }));
  return { ok: true, catalogs: mergeCatalogs(lists), bms: [...bms], failures };
}
