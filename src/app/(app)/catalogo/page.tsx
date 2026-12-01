import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { mensagemCatalogo, type Catalogo } from "@/lib/meta/catalog-rules";
import { connectionAuth, listBusinesses, listCatalogs, MAX_BMS } from "@/lib/meta/catalogs";
import { createClient } from "@/lib/supabase/server";
import { CatalogoView } from "./catalogo-view";

export const metadata: Metadata = { title: "Catálogo" };

export default async function CatalogoPage({ searchParams }: { searchParams: Promise<{ perfil?: string }> }) {
  await connection(); // dados ao vivo da Meta, por requisição
  const me = await requireMember();
  const { perfil } = await searchParams;
  // colunas explícitas: token_enc nunca sai do servidor
  const { data } = await (await createClient()).from("connections").select("id,name").order("name");
  const perfis = (data ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));
  const atual = perfis.find((p) => p.id === perfil) ?? perfis[0];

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
      atualizadoEm={new Date().toISOString()} podeCriar={me.role === "dono"}
    />
  );
}
