"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { mensagemCatalogo, type Catalogo } from "@/lib/meta/catalog-rules";
import { connectionAuth, listBusinesses, listCatalogs, type ConnAuth } from "@/lib/meta/catalogs";
import { graphPaged } from "@/lib/meta/client";
import { connectToCatalog, graphIds, ownerBusiness, pixelAuth, shareWithAccount, shareWithAgency } from "@/lib/meta/pixels";
import { createClient } from "@/lib/supabase/server";
import { juntarCatalogos, mensagemPixel, situacaoPixel, type CatalogoPx, type ItemResultado } from "./pixel-rules";

export type ResultadoPixel = { ok: true; itens: ItemResultado[] } | { ok: false; error: string };
type Tipo = "contas" | "bm" | "catalogos";

const ID = z.string().regex(/^\d{1,25}$/);
const MAX_ALVOS = 50; // shortcut: execução síncrona; acima disso, divida em várias rodadas

// só o dono; o pixel precisa estar em alguma conta do app e ter uma conexão utilizável
async function preparar(pixelId: unknown): Promise<{ a: ConnAuth; pixelId: string } | string> {
  const me = await requireMember();
  if (me.role !== "dono") return "Só o dono pode compartilhar pixels.";
  const p = ID.safeParse(pixelId);
  if (!p.success) return "Pixel inválido.";
  const a = await pixelAuth(p.data);
  if (!a) return "Este pixel não está no app ou o perfil dele não pode ser usado.";
  return { a, pixelId: p.data };
}

const log = (tipo: Tipo, pixelId: string, itens: ItemResultado[], erro?: string) =>
  logActivity({
    action: "pixel.compartilhar", targetType: "pixel", targetId: pixelId, result: !erro && itens.every((i) => i.ok) ? "ok" : "erro",
    detail: { tipo, ok: itens.filter((i) => i.ok).length, erro: itens.filter((i) => !i.ok).length, itens, ...(erro ? { falha: erro } : {}) },
  });

// executa um a um (a Meta não tem lote para estas arestas) e registra uma linha de resumo
async function executar(tipo: Tipo, pixelId: string, alvos: string[], fn: (alvo: string) => Promise<unknown>): Promise<ResultadoPixel> {
  const itens: ItemResultado[] = [];
  for (const alvo of alvos) {
    try {
      await fn(alvo);
      itens.push({ alvo, ok: true });
    } catch (e) {
      itens.push({ alvo, ok: false, erro: mensagemPixel(e) });
    }
  }
  await log(tipo, pixelId, itens);
  return { ok: true, itens };
}

// BM dona do pixel: as arestas de compartilhamento exigem o parâmetro business
async function dona(tipo: Tipo, a: ConnAuth, pixelId: string): Promise<string | { error: string }> {
  let bm: string | null;
  try {
    bm = await ownerBusiness(a, pixelId);
  } catch (e) {
    const error = mensagemPixel(e);
    await log(tipo, pixelId, [], error);
    return { error };
  }
  if (bm) return bm;
  const error = "Este pixel não pertence a uma BM; compartilhe pelo Gerenciador de Eventos.";
  await log(tipo, pixelId, [], error);
  return { error };
}

export async function compartilharComContas(input: { pixelId: string; contas: string[] }): Promise<ResultadoPixel> {
  const ctx = await preparar(input?.pixelId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const p = z.array(ID).min(1).max(MAX_ALVOS).safeParse(input.contas);
  if (!p.success) return { ok: false, error: `Escolha de 1 a ${MAX_ALVOS} contas.` };
  const contas = [...new Set(p.data)];
  // só contas de anúncio que existem no app
  const { data } = await (await createClient()).from("ad_accounts").select("fb_account_id").in("fb_account_id", contas.map((c) => `act_${c}`));
  if ((data ?? []).length !== contas.length) return { ok: false, error: "Alguma conta escolhida não está no app." };
  const bm = await dona("contas", ctx.a, ctx.pixelId);
  if (typeof bm !== "string") return { ok: false, error: bm.error };
  return executar("contas", ctx.pixelId, contas, (c) => shareWithAccount(ctx.a, ctx.pixelId, bm, c));
}

export async function compartilharComBm(input: { pixelId: string; bmId: string }): Promise<ResultadoPixel> {
  const ctx = await preparar(input?.pixelId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const p = ID.safeParse(input.bmId?.trim());
  if (!p.success) return { ok: false, error: "Informe o ID numérico da BM parceira." };
  const bm = await dona("bm", ctx.a, ctx.pixelId);
  if (typeof bm !== "string") return { ok: false, error: bm.error };
  if (bm === p.data) return { ok: false, error: "Esta já é a BM dona do pixel." };
  return executar("bm", ctx.pixelId, [p.data], (agency) => shareWithAgency(ctx.a, ctx.pixelId, bm, agency));
}

export async function compartilharComCatalogos(input: { pixelId: string; catalogos: string[] }): Promise<ResultadoPixel> {
  const ctx = await preparar(input?.pixelId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const p = z.array(ID).min(1).max(MAX_ALVOS).safeParse(input.catalogos);
  if (!p.success) return { ok: false, error: `Escolha de 1 a ${MAX_ALVOS} catálogos.` };
  return executar("catalogos", ctx.pixelId, [...new Set(p.data)], (c) => connectToCatalog(ctx.a, ctx.pixelId, c));
}

// catálogos das BMs do perfil do pixel; erro numa BM vira aviso e não derruba as outras
export async function catalogosDoPixel(pixelId: string): Promise<{ ok: true; catalogos: Catalogo[]; avisos: string[] } | { ok: false; error: string }> {
  const ctx = await preparar(pixelId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const avisos: string[] = [];
  const catalogos: Catalogo[] = [];
  let bms: { id: string; name: string }[] = [];
  try {
    bms = await listBusinesses(ctx.a);
  } catch (e) {
    return { ok: false, error: mensagemCatalogo(e) };
  }
  await Promise.all(bms.map((b) => listCatalogs(ctx.a, b).then((c) => void catalogos.push(...c), (e) => void avisos.push(`${b.name}: ${mensagemCatalogo(e)}`))));
  catalogos.sort((x, y) => x.name.localeCompare(y.name));
  return { ok: true, catalogos, avisos };
}

// aba Catálogos: catálogos das BMs de cada perfil do app (qualquer membro lê; RLS das conexões), lidos na Meta e não guardados.
// bms = BMs que algum perfil enxerga ("Você pode compartilhar por ela"; o papel de admin não é conferido)
export async function catalogosDosPerfis(): Promise<{ ok: true; catalogos: CatalogoPx[]; bms: string[]; falhas: string[] } | { ok: false; error: string }> {
  await requireMember();
  const { data } = await (await createClient()).from("connections").select("id,name").order("name");
  const falhas: string[] = [];
  const bms = new Set<string>();
  const listas = await Promise.all((data ?? []).map(async (c): Promise<CatalogoPx[]> => {
    const a = await connectionAuth(c.id as string);
    if (!a) { falhas.push(`${c.name}: não foi possível usar este perfil.`); return []; }
    let doPerfil: { id: string; name: string }[];
    try {
      doPerfil = await listBusinesses(a);
    } catch (e) {
      falhas.push(`${c.name}: ${mensagemCatalogo(e)}`);
      return [];
    }
    for (const b of doPerfil) bms.add(b.id);
    const out: CatalogoPx[] = [];
    await Promise.all(doPerfil.map((b) => listCatalogs(a, b).then((cs) => void out.push(...cs), (e) => void falhas.push(`${b.name}: ${mensagemCatalogo(e)}`))));
    // a Meta recusou external_event_sources na lista: lê os pixels catálogo a catálogo; se falhar, fica sem pixels lidos ("—")
    await Promise.all(out.filter((x) => !x.pixels).map((x) =>
      graphPaged<{ id: string; name?: string }>(a.token, `${x.id}/external_event_sources`, { fields: "id,name", limit: 100 }, { appSecret: a.appSecret, proxy: a.proxy })
        .then((ps) => { x.pixels = ps.map((p) => ({ id: p.id, name: p.name ?? p.id })); }, () => {})));
    // situação e BM dona dos pixels ligados; se a leitura falhar, ficam sem esses dados
    const ids = [...new Set(out.flatMap((x) => x.pixels?.map((p) => p.id) ?? []))];
    const info = ids.length ? await graphIds<{ last_fired_time?: string; is_unavailable?: boolean; owner_business?: { id: string; name: string } }>(a, ids, "last_fired_time,is_unavailable,owner_business{id,name}").catch(() => ({})) : {};
    const agora = Date.now();
    return out.map((x) => ({
      ...x,
      pixels: x.pixels?.map((p) => {
        const v = (info as Record<string, { last_fired_time?: string; is_unavailable?: boolean; owner_business?: { id: string; name: string } }>)[p.id];
        return v ? { ...p, situacao: situacaoPixel(v.last_fired_time, agora, !!v.is_unavailable), dona: v.owner_business ?? null } : p;
      }),
    }));
  }));
  return { ok: true, catalogos: juntarCatalogos(listas), bms: [...bms], falhas };
}
