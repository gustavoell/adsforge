import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { mensagemCatalogo, type Catalogo } from "@/lib/meta/catalog-rules";
import { connectionAuth, listBusinesses, listCatalogs, MAX_BMS, readCatalog, type CatalogoInfo } from "@/lib/meta/catalogs";
import { graphIds } from "@/lib/meta/pixels";
import { createClient } from "@/lib/supabase/server";
import { situacaoPixel, type Situacao } from "../pixels/pixel-rules";
import { CatalogoView } from "./catalogo-view";
import { CatalogoDetalhe, type PixelApp } from "./detalhe-view";

export const metadata: Metadata = { title: "Catálogo" };

export default async function CatalogoPage({ searchParams }: { searchParams: Promise<{ perfil?: string; catalogo?: string }> }) {
  await connection(); // dados ao vivo da Meta, por requisição
  const me = await requireMember();
  const { perfil, catalogo } = await searchParams;
  const sb = await createClient();
  // colunas explícitas: token_enc nunca sai do servidor
  const [{ data }, { data: px }] = await Promise.all([
    sb.from("connections").select("id,name").order("name"),
    // pixels do app (RLS) para "Compartilhar um pixel"; só o dono compartilha
    me.role === "dono" ? sb.from("pixels").select("fb_pixel_id,name").order("name") : Promise.resolve({ data: [] as { fb_pixel_id: string; name: string }[] }),
  ]);
  const perfis = (data ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));
  const atual = perfis.find((p) => p.id === perfil) ?? perfis[0];
  const pixels: PixelApp[] = [...new Map((px ?? []).map((p) => [p.fb_pixel_id as string, { id: p.fb_pixel_id as string, name: p.name as string, contas: [] }])).values()];

  if (catalogo !== undefined && atual) {
    if (!/^\d{1,25}$/.test(catalogo)) redirect(`/catalogo?perfil=${atual.id}`);
    const d = await lerDetalhe(atual.id, catalogo);
    return (
      <CatalogoDetalhe
        key={`${atual.id}:${catalogo}`} perfis={perfis} perfil={atual} catalogId={catalogo} info={d.info} erro={d.erro} situacao={d.situacao}
        pixelsApp={pixels} atualizadoEm={new Date().toISOString()} dono={me.role === "dono"}
      />
    );
  }

  const avisos: string[] = [];
  let bms: { id: string; name: string }[] = [];
  const rows: Catalogo[] = [];
  if (atual) {
    const a = await connectionAuth(atual.id);
    if (!a) avisos.push("Não foi possível usar este perfil.");
    else {
      try {
        bms = await listBusinesses(a);
      } catch (e) {
        avisos.push(`Não deu para atualizar: ${mensagemCatalogo(e)}`); // padrão de erro da referência
      }
      if (bms.length >= MAX_BMS) avisos.push(`Mostrando só as primeiras ${MAX_BMS} BMs deste perfil.`);
      // erro numa BM (ex.: sem catalog_management) não derruba as outras
      await Promise.all(bms.map((b) => listCatalogs(a, b).then((c) => void rows.push(...c), (e) => void avisos.push(`${b.name}: ${mensagemCatalogo(e)}`))));
    }
  }
  rows.sort((x, y) => x.name.localeCompare(y.name));

  return (
    // key: trocar de perfil recomeça a tela (filtros de coluna não passam de um perfil para outro)
    <CatalogoView
      key={atual?.id ?? "nenhum"} perfis={perfis} perfilId={atual?.id ?? null} bms={bms} rows={rows} avisos={avisos}
      atualizadoEm={new Date().toISOString()} podeCriar={me.role === "dono"} pixels={pixels}
    />
  );
}

// cabeçalho do detalhe lido na Meta; a situação dos pixels é extra (se falhar, fica "Sem informação")
async function lerDetalhe(perfilId: string, catalogId: string): Promise<{ info: CatalogoInfo | null; erro: string | null; situacao: Record<string, Situacao> }> {
  const situacao: Record<string, Situacao> = {};
  const a = await connectionAuth(perfilId);
  if (!a) return { info: null, erro: "Não foi possível usar este perfil.", situacao };
  let info: CatalogoInfo;
  try {
    info = await readCatalog(a, catalogId);
  } catch (e) {
    return { info: null, erro: mensagemCatalogo(e), situacao };
  }
  const ids = info.pixels?.map((p) => p.id) ?? [];
  if (ids.length) {
    await graphIds<{ last_fired_time?: string; is_unavailable?: boolean }>(a, ids, "last_fired_time,is_unavailable").then(
      (r) => { for (const [id, v] of Object.entries(r)) situacao[id] = situacaoPixel(v.last_fired_time, Date.now(), !!v.is_unavailable); },
      () => {},
    );
  }
  return { info, erro: null, situacao };
}
