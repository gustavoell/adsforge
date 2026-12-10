import type { Metadata } from "next";
import { connection } from "next/server";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountBlock, defaultTForm } from "@/lib/bulk/plan";
import { noPayment } from "@/lib/accounts";
import { listPagePools } from "@/lib/page-pools";
import { tokenPrefix } from "@/lib/protection";
import { toForm } from "@/lib/audiences";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Draft, Lookups, UI } from "./types";
import { Wizard } from "./wizard";

export const metadata: Metadata = { title: "Nova Campanha" };

export default async function CreateCampaignPage({ searchParams }: { searchParams: Promise<{ rascunho?: string }> }) {
  await connection(); // per-request data
  const me = await requireMember();
  if (me.role === "visualizador") return <p className="text-sm text-muted-foreground">Seu papel é somente leitura; peça acesso de gestor para criar campanhas.</p>;
  const { rascunho: draftId } = await searchParams;
  const sb = await createClient(); // RLS: only accounts granted to the member

  const [{ data: accts }, { data: pgs }, { data: pxs }, { data: media }, { data: presets }, draft, { data: prefs }, { data: protections }, pools] = await Promise.all([
    sb.from("ad_accounts").select("id,name,nickname,currency,fb_account_id,connection_id,status,archived,timezone,payment_state,last_sync_at").eq("archived", false).order("name"),
    sb.from("pages").select("id,connection_id,fb_page_id,name,ig_account_id,ig_username,blacklisted").eq("can_advertise", true).order("name"),
    sb.from("pixels").select("ad_account_id,fb_pixel_id,name"),
    sb.from("media").select("id,name,kind,storage_path,width,height,size_bytes,mime_type").eq("status", "ready").order("name").limit(300),
    sb.from("presets").select("id,kind,name,data,created_at").order("name"),
    draftId && /^[0-9a-f-]{36}$/i.test(draftId) ? sb.from("bulk_jobs").select("id,config,status").eq("id", draftId).is("deleted_at", null).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("member_settings").select("currency,timezone").eq("user_id", me.userId).maybeSingle(),
    sb.from("landing_protections").select("id,name,token,allowed_domains,anti_clone,anti_spy").eq("active", true).order("name"),
    listPagePools(sb),
  ]);

  const imgs = (media ?? []).filter((m) => m.kind === "image");
  const thumbs = new Map<string, string>();
  if (imgs.length) {
    const { data } = await admin().storage.from("media").createSignedUrls(imgs.map((m) => m.storage_path), 3600);
    for (const s of data ?? []) if (s.signedUrl && s.path) thumbs.set(s.path, s.signedUrl);
  }

  const allPages = (pgs ?? []) as { id: string; connection_id: string; fb_page_id: string; name: string; ig_account_id: string | null; ig_username: string | null; blacklisted?: boolean }[];
  const lk: Lookups = {
    accounts: (accts ?? []).map((a) => ({
      id: a.id, name: a.nickname || a.name, currency: a.currency, fbId: a.fb_account_id, connectionId: a.connection_id,
      block: accountBlock(a, canAct(me.role, a.id, me.allowedAccountIds)),
      status: a.status, timezone: a.timezone, noPayment: noPayment(a.payment_state, a.last_sync_at), lastSyncAt: a.last_sync_at,
    })),
    pages: allPages.filter((p) => !p.blacklisted).map((p) => ({ id: p.id, connectionId: p.connection_id, fbPageId: p.fb_page_id, name: p.name, igId: p.ig_account_id, igUser: p.ig_username })),
    blacklistedPages: allPages.filter((p) => !!p.blacklisted).map((p) => ({ id: p.id, connectionId: p.connection_id, fbPageId: p.fb_page_id, name: p.name })),
    pagePools: pools.map((pl) => ({
      id: pl.id,
      name: pl.name,
      description: pl.description,
      items: pl.items.map((it) => ({
        pageId: it.pageId,
        fbPageId: it.fbPageId,
        name: it.name,
        connectionId: it.connectionId,
        canAdvertise: it.canAdvertise,
        blacklisted: it.blacklisted,
        igId: it.igId,
        igUser: it.igUser,
      })),
    })),
    pixels: (pxs ?? []).map((p) => ({ adAccountId: p.ad_account_id, fbPixelId: p.fb_pixel_id, name: p.name })),
    media: (media ?? []).map((m) => ({ id: m.id, name: m.name, kind: m.kind, thumb: thumbs.get(m.storage_path) ?? null, ready: true, width: m.width, height: m.height, sizeBytes: m.size_bytes, mimeType: m.mime_type })),
    presets: (presets ?? []).map((p) => ({ id: p.id, kind: p.kind, name: p.name, data: p.data, createdAt: p.created_at })),
    protections: (protections ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      tokenPrefix: tokenPrefix(p.token),
      allowedDomains: p.allowed_domains ?? [],
      antiClone: !!p.anti_clone,
      antiSpy: !!p.anti_spy,
    })),
    memberCurrency: prefs?.currency ?? null, memberTimezone: prefs?.timezone ?? "America/Sao_Paulo",
  };

  const d = draft.data && draft.data.status === "draft" ? draft.data : null;
  const { _ui, ...config } = ((d?.config ?? {}) as Draft & { _ui?: Partial<UI> });
  // job published before _ui was stored: the Audience form comes from the targeting itself, not the default
  const tform = config.targeting ? toForm(config.targeting) : defaultTForm;
  return <Wizard lk={lk} jobId={d?.id} initial={config} initialUI={{ groupOf: {}, tform, ..._ui }} />;
}
