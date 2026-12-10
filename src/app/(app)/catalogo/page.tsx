import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { catalogErrorMessage, type CatalogListItem } from "@/lib/meta/catalog-rules";
import { connectionAuth, listBusinesses, listCatalogs, MAX_BMS, readCatalog, type CatalogInfo } from "@/lib/meta/catalogs";
import { graphIds } from "@/lib/meta/pixels";
import { createClient } from "@/lib/supabase/server";
import { pixelState, type PixelState } from "../pixels/pixel-rules";
import { CatalogView } from "./catalog-view";
import { CatalogDetail, type PixelApp } from "./detail-view";

export const metadata: Metadata = { title: "Catálogo" };

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ perfil?: string; catalogo?: string }> }) {
  await connection(); // live Meta data, per request
  const me = await requireMember();
  const { perfil: profileParam, catalogo: catalogParam } = await searchParams;
  const sb = await createClient();
  // explicit columns: token_enc never leaves the server
  const [{ data }, { data: px }] = await Promise.all([
    sb.from("connections").select("id,name").order("name"),
    // the app's pixels (RLS) for "Compartilhar um pixel"; only the owner shares
    me.role === "dono" ? sb.from("pixels").select("fb_pixel_id,name").order("name") : Promise.resolve({ data: [] as { fb_pixel_id: string; name: string }[] }),
  ]);
  const profiles = (data ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));
  const current = profiles.find((p) => p.id === profileParam) ?? profiles[0];
  const pixels: PixelApp[] = [...new Map((px ?? []).map((p) => [p.fb_pixel_id as string, { id: p.fb_pixel_id as string, name: p.name as string, accounts: [] }])).values()];

  if (catalogParam !== undefined && current) {
    if (!/^\d{1,25}$/.test(catalogParam)) redirect(`/catalogo?perfil=${current.id}`);
    const d = await readDetail(current.id, catalogParam);
    return (
      <CatalogDetail
        key={`${current.id}:${catalogParam}`} profiles={profiles} profile={current} catalogId={catalogParam} info={d.info} error={d.error} pixelStatus={d.pixelStatus}
        appPixels={pixels} updatedAt={new Date().toISOString()} isOwner={me.role === "dono"}
      />
    );
  }

  const notices: string[] = [];
  let bms: { id: string; name: string }[] = [];
  const rows: CatalogListItem[] = [];
  if (current) {
    const a = await connectionAuth(current.id);
    if (!a) notices.push("Não foi possível usar este perfil.");
    else {
      try {
        bms = await listBusinesses(a);
      } catch (e) {
        notices.push(`Não deu para atualizar: ${catalogErrorMessage(e)}`); // the reference's error pattern
      }
      if (bms.length >= MAX_BMS) notices.push(`Mostrando só as primeiras ${MAX_BMS} BMs deste perfil.`);
      // an error in one BM (e.g. no catalog_management) does not take down the others
      await Promise.all(bms.map((b) => listCatalogs(a, b).then((c) => void rows.push(...c), (e) => void notices.push(`${b.name}: ${catalogErrorMessage(e)}`))));
    }
  }
  rows.sort((x, y) => x.name.localeCompare(y.name));

  return (
    // key: switching profiles restarts the screen (column filters do not carry over from one profile to another)
    <CatalogView
      key={current?.id ?? "nenhum"} profiles={profiles} profileId={current?.id ?? null} bms={bms} rows={rows} notices={notices}
      updatedAt={new Date().toISOString()} canCreate={me.role === "dono"} pixels={pixels}
    />
  );
}

// detail header read from Meta; the pixel status is extra (if it fails, it stays "Sem informação")
async function readDetail(profileId: string, catalogId: string): Promise<{ info: CatalogInfo | null; error: string | null; pixelStatus: Record<string, PixelState> }> {
  const pixelStatus: Record<string, PixelState> = {};
  const a = await connectionAuth(profileId);
  if (!a) return { info: null, error: "Não foi possível usar este perfil.", pixelStatus };
  let info: CatalogInfo;
  try {
    info = await readCatalog(a, catalogId);
  } catch (e) {
    return { info: null, error: catalogErrorMessage(e), pixelStatus };
  }
  const ids = info.pixels?.map((p) => p.id) ?? [];
  if (ids.length) {
    await graphIds<{ last_fired_time?: string; is_unavailable?: boolean }>(a, ids, "last_fired_time,is_unavailable").then(
      (r) => { for (const [id, v] of Object.entries(r)) pixelStatus[id] = pixelState(v.last_fired_time, Date.now(), !!v.is_unavailable); },
      () => {},
    );
  }
  return { info, error: null, pixelStatus };
}
