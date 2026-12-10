import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { ProtectionView, type AlertRow, type ProtectionRow } from "./protection-view";

export const metadata: Metadata = { title: "Anti-Spy / Anti-Clone" };

const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);

export default async function ProtectionPage() {
  await connection();
  const me = await requireMember();
  const sb = await createClient();

  const [{ data: rows, error }, { data: evs, error: evErr }] = await Promise.all([
    sb
      .from("landing_protections")
      .select("id,name,token,allowed_domains,redirect_url,anti_clone,anti_spy,block_copy,block_iframe,active,created_at")
      .order("created_at", { ascending: false }),
    sb
      .from("landing_clone_events")
      .select("id,protection_id,detected_host,detected_url,kind,hits,first_seen_at,last_seen_at")
      .order("last_seen_at", { ascending: false })
      .limit(100),
  ]);

  const missingMigration = (!!error && MISSING_TABLE_CODES.has(error.code)) || (!!evErr && MISSING_TABLE_CODES.has(evErr.code));
  const otherError = (!!error && !MISSING_TABLE_CODES.has(error.code)) || (!!evErr && !MISSING_TABLE_CODES.has(evErr.code));
  if (error && !MISSING_TABLE_CODES.has(error.code)) console.error("protecao:", error.message);
  if (evErr && !MISSING_TABLE_CODES.has(evErr.code)) console.error("protecao events:", evErr.message);

  const profiles: ProtectionRow[] = (rows ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    token: r.token,
    domains: r.allowed_domains ?? [],
    redirectUrl: r.redirect_url,
    antiClone: !!r.anti_clone,
    antiSpy: !!r.anti_spy,
    blockCopy: !!r.block_copy,
    blockIframe: !!r.block_iframe,
    active: !!r.active,
    createdAt: r.created_at,
  }));
  const profileNames = new Map(profiles.map((p) => [p.id, p.name]));
  const alerts: AlertRow[] = (evs ?? []).map((e) => ({
    id: e.id,
    protectionId: e.protection_id,
    profileName: profileNames.get(e.protection_id) ?? "Perfil removido",
    host: e.detected_host,
    url: e.detected_url,
    kind: e.kind as "clone" | "iframe" | "spy",
    hits: e.hits,
    seenAt: e.last_seen_at,
  }));

  const endpointUrl = `${env.APP_URL.replace(/\/+$/, "")}/api/protecao/alerta`;
  return (
    <ProtectionView
      profiles={profiles}
      alerts={alerts}
      endpointUrl={endpointUrl}
      canEdit={me.role !== "visualizador"}
      missingMigration={missingMigration}
      error={otherError}
    />
  );
}
