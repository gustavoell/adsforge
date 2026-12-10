import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { connectionAuth } from "@/lib/meta/catalogs";
import { graphIds } from "@/lib/meta/pixels";
import { createClient } from "@/lib/supabase/server";
import { parseMetaTime, pixelState, type TargetAccount, type PixelState } from "./pixel-rules";
import { PixelsView, type PixelMeta, type PixelRow } from "./pixels-view";

export const metadata: Metadata = { title: "Pixels" };
// dynamic page (connection()): the timestamp is the request's
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

export default async function PixelsPage() {
  await connection(); // per-request data
  const me = await requireMember();
  const sb = await createClient(); // RLS: only pixels of accounts the member has access to
  const [{ data: pixels }, { data: accounts }, { data: connections }, { data: jobs }] = await Promise.all([
    sb.from("pixels").select("ad_account_id,fb_pixel_id,name").order("name"),
    sb.from("ad_accounts").select("id,name,nickname,fb_account_id,connection_id,status").order("name"),
    sb.from("connections").select("id,name").order("name"), // explicit columns: token_enc never leaves the server
    // queues from the last 30 days that left draft: "Usado em N filas" and the "em uso" rule
    sb.from("bulk_jobs").select("created_at,accounts:config->accounts").neq("status", "draft").is("deleted_at", null)
      .gte("created_at", daysAgo(30)),
  ]);
  const profiles = (connections ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));
  const jobUsage: Record<string, { n: number; lastUsedAt: string }> = {};
  for (const l of jobs ?? []) {
    const ids = new Set(((l.accounts ?? []) as { pixelId?: string }[]).map((a) => a?.pixelId).filter(Boolean) as string[]);
    for (const id of ids) {
      const f = (jobUsage[id] ??= { n: 0, lastUsedAt: l.created_at as string });
      f.n++;
      if ((l.created_at as string) > f.lastUsedAt) f.lastUsedAt = l.created_at as string;
    }
  }
  const accountById = new Map((accounts ?? []).map((c) => [c.id as string, c]));
  // live and cheap read (?ids= batched, per connection): pixel state and the account's BM; on failure, the data is left out
  const groups = new Map<string, { pixels: Set<string>; accounts: string[] }>();
  const group = (id: string) => groups.get(id) ?? groups.set(id, { pixels: new Set(), accounts: [] }).get(id)!;
  for (const c of accounts ?? []) if (c.connection_id) group(c.connection_id).accounts.push(c.fb_account_id);
  const seen = new Set<string>();
  for (const p of pixels ?? []) {
    const cid = accountById.get(p.ad_account_id)?.connection_id;
    if (cid && !seen.has(p.fb_pixel_id)) { seen.add(p.fb_pixel_id); group(cid).pixels.add(p.fb_pixel_id); }
  }
  const states: Record<string, PixelState> = {};
  const meta: Record<string, PixelMeta> = {};
  const bmByAccount: Record<string, { id: string; name: string }> = {};
  const failures: string[] = []; // profiles that couldn't be read (expired token, Meta down): the header warns instead of only saying "Lido às"
  await Promise.all([...groups].map(async ([cid, g]) => {
    const a = await connectionAuth(cid);
    if (!a) { failures.push(cid); return; }
    await Promise.all([
      graphIds<{ last_fired_time?: string; is_unavailable?: boolean; owner_business?: { id: string; name: string } }>(a, [...g.pixels], "last_fired_time,is_unavailable,owner_business{id,name}")
        .then((r) => {
          for (const [id, v] of Object.entries(r)) {
            states[id] = pixelState(v.last_fired_time, Date.now(), !!v.is_unavailable);
            meta[id] = { owner: v.owner_business ?? null, lastEvent: parseMetaTime(v.last_fired_time) };
          }
        }, () => { failures.push(cid); }),
      graphIds<{ business?: { id: string; name: string } }>(a, g.accounts, "business{id,name}")
        .then((r) => { for (const [id, v] of Object.entries(r)) if (v.business) bmByAccount[id] = v.business; }, () => { failures.push(cid); }),
    ]);
  }));

  const rows: PixelRow[] = (pixels ?? []).map((p) => {
    const c = accountById.get(p.ad_account_id);
    return {
      key: `${p.ad_account_id}:${p.fb_pixel_id}`, id: p.fb_pixel_id, name: p.name, account: (c?.nickname || c?.name || "—") as string,
      accountId: ((c?.fb_account_id as string) ?? "").replace(/^act_/, ""), bm: bmByAccount[c?.fb_account_id as string]?.name ?? null, active: c?.status === "ativa",
      bmId: bmByAccount[c?.fb_account_id as string]?.id ?? null, profile: (c?.connection_id as string | null) ?? null,
    };
  });
  const targets: TargetAccount[] = (accounts ?? []).map((c) => ({
    fb: (c.fb_account_id as string).replace(/^act_/, ""), name: (c.nickname || c.name) as string,
    bmId: bmByAccount[c.fb_account_id]?.id ?? null, bmName: bmByAccount[c.fb_account_id]?.name ?? null, active: c.status === "ativa",
    status: c.status as string | null, profile: c.connection_id as string | null,
  }));
  return <PixelsView rows={rows} accounts={targets} states={states} meta={meta} jobUsage={jobUsage} isOwner={me.role === "dono"} profiles={profiles} readAt={new Date().toISOString()} failed={failures.length > 0} />;
}
