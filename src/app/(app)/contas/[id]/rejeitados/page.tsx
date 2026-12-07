import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { RejeitadosView, type RejeitadosMediaOpt, type RejeitadosPageOpt } from "./rejeitados-view";

export const metadata: Metadata = { title: "Contas de Anúncio" };

export default async function RejeitadosPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const me = await requireMember();
  if (!z.uuid().safeParse(id).success || !canView(me.role, id, me.allowedAccountIds)) notFound();

  const canEdit = canAct(me.role, id, me.allowedAccountIds);
  const sb = await createClient();
  const [{ data: account }, { data: mediaRows }] = await Promise.all([
    sb.from("ad_accounts").select("connection_id").eq("id", id).maybeSingle(),
    canEdit
      ? sb.from("media").select("id,name,kind,storage_path").eq("status", "ready").order("name").limit(300)
      : Promise.resolve({ data: [] as { id: string; name: string; kind: "image" | "video"; storage_path: string }[] }),
  ]);

  const { data: pageRows } =
    canEdit && account?.connection_id
      ? await sb.from("pages").select("fb_page_id,name").eq("connection_id", account.connection_id).eq("can_advertise", true).order("name")
      : { data: [] as { fb_page_id: string; name: string }[] };

  const imgs = (mediaRows ?? []).filter((m) => m.kind === "image");
  const thumbs = new Map<string, string>();
  if (imgs.length) {
    const { data } = await admin().storage.from("media").createSignedUrls(imgs.map((m) => m.storage_path), 3600);
    for (const s of data ?? []) if (s.signedUrl && s.path) thumbs.set(s.path, s.signedUrl);
  }

  const media: RejeitadosMediaOpt[] = (mediaRows ?? []).map((m) => ({
    id: m.id,
    name: m.name,
    kind: m.kind,
    thumb: thumbs.get(m.storage_path) ?? null,
  }));

  const pages: RejeitadosPageOpt[] = (pageRows ?? []).map((p) => ({
    fbPageId: p.fb_page_id,
    name: p.name,
  }));

  return <RejeitadosView id={id} canEdit={canEdit} media={media} pages={pages} />;
}
