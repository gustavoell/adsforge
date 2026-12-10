import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import type { Page } from "@/lib/db-types";
import { listPagePools } from "@/lib/page-pools";
import { createClient } from "@/lib/supabase/server";
import { pageSlots } from "./logic";
import { PagesView, type PageListRow } from "./pages-view";

export const metadata: Metadata = { title: "Páginas" };

export default async function PagesPage() {
  await connection(); // per-request data
  const me = await requireMember();
  const sb = await createClient();
  const [{ data: pages }, { data: cats }, { data: vols }, { data: conns }, { data: accts }, pools] = await Promise.all([
    sb.from("pages").select("id,connection_id,fb_page_id,name,picture_url,ig_account_id,ig_username,can_advertise,blacklisted,blacklisted_at").order("name"),
    // shortcut: separate query so the screen doesn't break before migration 0020 (without it the query errors and the category shows "—"); merge after applying 0020
    sb.from("pages").select("id,category"),
    // same idea for the slots (migration 0028): without it the column shows "não sincronizado"
    sb.from("pages").select("id,ads_limit,ads_running,ads_volume_synced_at").order("name"),
    sb.from("connections").select("id,name,kind"),
    sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).order("name"), // RLS limits to what the member can see
    listPagePools(sb),
  ]);
  const conn = new Map((conns ?? []).map((c) => [c.id as string, c]));
  const categoryById = new Map(((cats ?? []) as Pick<Page, "id" | "category">[]).map((p) => [p.id, p.category]));
  const volume = new Map(((vols ?? []) as Pick<Page, "id" | "ads_limit" | "ads_running" | "ads_volume_synced_at">[]).map((p) => [p.id, p]));
  const rows: PageListRow[] = ((pages ?? []) as Omit<Page, "category">[]).map((p) => {
    const c = conn.get(p.connection_id);
    return {
      id: p.id, fbId: p.fb_page_id, name: p.name, picture: p.picture_url, canAdvertise: p.can_advertise, category: categoryById.get(p.id) || null,
      ig: p.ig_account_id ? (p.ig_username ? `@${p.ig_username}` : "Sim") : null,
      connectionId: p.connection_id, connection: (c?.name as string) ?? "—", access: c?.kind === "system_user" ? "BM" : "Perfil",
      blacklisted: !!p.blacklisted,
      blacklistedAt: p.blacklisted_at ?? null,
      slots: pageSlots(volume.get(p.id)),
    };
  });
  const profiles = (conns ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));
  const accounts = (accts ?? []).map((a) => ({ id: a.id as string, name: (a.nickname || a.name) as string }));
  return <PagesView rows={rows} profiles={profiles} accounts={accounts} pools={pools} isOwner={me.role === "dono"} canWrite={me.role !== "visualizador"} />;
}
