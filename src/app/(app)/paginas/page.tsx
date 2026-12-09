import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import type { Page } from "@/lib/db-types";
import { listPagePools } from "@/lib/paginas-pools";
import { createClient } from "@/lib/supabase/server";
import { slotsDaPagina } from "./logica";
import { PaginasView, type PaginaRow } from "./paginas-view";

export const metadata: Metadata = { title: "Páginas" };

export default async function PaginasPage() {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sb = await createClient();
  const [{ data: paginas }, { data: cats }, { data: vols }, { data: conns }, { data: accts }, pools] = await Promise.all([
    sb.from("pages").select("id,connection_id,fb_page_id,name,picture_url,ig_account_id,ig_username,can_advertise,blacklisted,blacklisted_at").order("name"),
    // shortcut: consulta à parte para a tela não quebrar antes da migração 0020 (sem ela vem erro e a categoria fica "—"), juntar depois de aplicar a 0020
    sb.from("pages").select("id,category"),
    // mesma ideia para os slots (migração 0028): sem ela a coluna fica "não sincronizado"
    sb.from("pages").select("id,ads_limit,ads_running,ads_volume_synced_at").order("name"),
    sb.from("connections").select("id,name,kind"),
    sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).order("name"), // RLS limita ao que o membro vê
    listPagePools(sb),
  ]);
  const conn = new Map((conns ?? []).map((c) => [c.id as string, c]));
  const categoria = new Map(((cats ?? []) as Pick<Page, "id" | "category">[]).map((p) => [p.id, p.category]));
  const volume = new Map(((vols ?? []) as Pick<Page, "id" | "ads_limit" | "ads_running" | "ads_volume_synced_at">[]).map((p) => [p.id, p]));
  const rows: PaginaRow[] = ((paginas ?? []) as Omit<Page, "category">[]).map((p) => {
    const c = conn.get(p.connection_id);
    return {
      id: p.id, fbId: p.fb_page_id, name: p.name, picture: p.picture_url, canAdvertise: p.can_advertise, category: categoria.get(p.id) || null,
      ig: p.ig_account_id ? (p.ig_username ? `@${p.ig_username}` : "Sim") : null,
      connectionId: p.connection_id, connection: (c?.name as string) ?? "—", access: c?.kind === "system_user" ? "BM" : "Perfil",
      blacklisted: !!p.blacklisted,
      blacklistedAt: p.blacklisted_at ?? null,
      slots: slotsDaPagina(volume.get(p.id)),
    };
  });
  const perfis = (conns ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));
  const contas = (accts ?? []).map((a) => ({ id: a.id as string, name: (a.nickname || a.name) as string }));
  return <PaginasView rows={rows} perfis={perfis} contas={contas} pools={pools} dono={me.role === "dono"} canWrite={me.role !== "visualizador"} />;
}
