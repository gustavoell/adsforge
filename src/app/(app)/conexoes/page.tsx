import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import type { ConnectionApp, ProxyMode, ProxyProtocol, ProxyRow, ProxySettingsRow } from "@/lib/db-types";
import { ensureDefaultConnectionApp, type ConnectionAppsDb } from "@/lib/meta/connection-apps";
import { formatProxyBadge } from "@/lib/proxy/resolve";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { ConnectionsView, type ConnectionAppRow, type ConnectionRow } from "./connections-view";
import { cardError } from "./card-error";

export const metadata: Metadata = { title: "Perfis Facebook" };

// token expired by date (the page is per request: the time is the request's)
const expired = (iso: string | null) => !!iso && Date.parse(iso) < Date.now();

const DEFAULT_SETTINGS: ProxySettingsRow = {
  id: 1,
  block_ip_leak: false,
  require_remote_dns: true,
  updated_at: new Date(0).toISOString(),
};

type ConnProxyMeta = {
  id: string;
  proxy_mode?: ProxyMode | null;
  proxy_id?: string | null;
  custom_proxy_protocol?: ProxyProtocol | null;
  custom_proxy_host?: string | null;
  custom_proxy_port?: number | null;
  custom_proxy_country?: string | null;
  custom_proxy_has_auth?: boolean | null;
  block_ip_leak?: boolean | null;
};

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ erro?: string; aba?: string }> }) {
  await connection(); // per-request data
  const me = await requireMember();
  const owner = me.role === "dono";
  const { erro: error, aba: tab } = await searchParams;
  const sb = await createClient();
  const sbAdmin = admin();

  // explicit columns: token_enc, app_secret_enc and proxy passwords never leave the server
  const [{ data: connections }, { data: accounts }, { data: pages }, { data: member }, proxyColsRes, proxiesRes, settingsRes, appsResInitial] = await Promise.all([
    sb.from("connections").select("id,kind,name,fb_name,fb_business_id,app_id,permissions,status,last_error,last_sync_at,token_expires_at,created_at").order("name"),
    sb.from("ad_accounts").select("connection_id,status"),
    sb.from("pages").select("connection_id"),
    sb.from("members").select("name").eq("user_id", me.userId).maybeSingle(),
    sbAdmin
      .from("connections")
      .select("id,proxy_mode,proxy_id,custom_proxy_protocol,custom_proxy_host,custom_proxy_port,custom_proxy_country,custom_proxy_has_auth,block_ip_leak"),
    sbAdmin
      .from("proxies")
      .select("id,name,protocol,host,port,has_auth,country,active,last_ip,last_country,last_latency_ms,last_checked_at,last_error,created_by,created_at")
      .order("name"),
    sbAdmin.from("proxy_settings").select("id,block_ip_leak,require_remote_dns,updated_at").eq("id", 1).maybeSingle(),
    sbAdmin
      .from("connection_apps")
      .select("id,connection_id,label,app_id,is_default,active,status,last_error,last_used_at,created_at")
      .order("created_at", { ascending: true }),
  ]);

  // If a connection was created after the migration with no row in connection_apps, ensures APP 1 automatically
  let appsData = !appsResInitial.error && appsResInitial.data ? (appsResInitial.data as ConnectionApp[]) : [];
  if (!appsResInitial.error && owner && connections?.length) {
    const withApps = new Set(appsData.map((a) => a.connection_id));
    const withoutApps = connections.filter((c) => !withApps.has(c.id)).map((c) => c.id);
    if (withoutApps.length) {
      const { data: missing } = await sbAdmin
        .from("connections")
        .select("id,kind,name,token_enc,app_secret_enc,app_id,status,last_error")
        .in("id", withoutApps);
      for (const f of missing ?? []) {
        await ensureDefaultConnectionApp(sbAdmin as unknown as ConnectionAppsDb, f as never).catch(() => {});
      }
      const { data: reloaded } = await sbAdmin
        .from("connection_apps")
        .select("id,connection_id,label,app_id,is_default,active,status,last_error,last_used_at,created_at")
        .order("created_at", { ascending: true });
      if (reloaded) appsData = reloaded as ConnectionApp[];
    }
  }

  const appsByConn = new Map<string, ConnectionApp[]>();
  for (const a of appsData) {
    const list = appsByConn.get(a.connection_id) ?? [];
    list.push(a);
    appsByConn.set(a.connection_id, list);
  }

  const allProxies = (!proxiesRes.error && proxiesRes.data ? proxiesRes.data : []) as ProxyRow[];
  const proxyById = new Map(allProxies.map((p) => [p.id, p]));
  const metaByConnId = new Map(
    (!proxyColsRes.error && proxyColsRes.data ? (proxyColsRes.data as ConnProxyMeta[]) : []).map((m) => [m.id, m]),
  );
  const proxySettings: ProxySettingsRow =
    !settingsRes.error && settingsRes.data ? (settingsRes.data as ProxySettingsRow) : DEFAULT_SETTINGS;

  const count = (rows: { connection_id: string | null }[] | null) => {
    const m = new Map<string, number>();
    (rows ?? []).forEach((r) => r.connection_id && m.set(r.connection_id, (m.get(r.connection_id) ?? 0) + 1));
    return m;
  };
  const nAccounts = count((accounts ?? []).filter((c) => c.status !== "sumiu"));
  const nPages = count(pages);

  const rows: ConnectionRow[] = (connections ?? []).map((c) => {
    const pm = metaByConnId.get(c.id);
    const connApps = appsByConn.get(c.id) ?? [];
    const mappedApps: ConnectionAppRow[] = owner
      ? connApps.map((a) => ({
          id: a.id,
          label: a.label,
          appId: a.app_id,
          isDefault: a.is_default,
          active: a.active,
          status: a.status,
          lastError: cardError(a.last_error),
          lastUsedAt: a.last_used_at,
          createdAt: a.created_at,
        }))
      : [];
    const proxyMode: ProxyMode = pm?.proxy_mode ?? "none";
    const proxyLabel = formatProxyBadge(
      {
        proxy_mode: proxyMode,
        proxy_id: pm?.proxy_id ?? null,
        custom_proxy_protocol: pm?.custom_proxy_protocol ?? null,
        custom_proxy_country: pm?.custom_proxy_country ?? null,
      },
      proxyById,
    );
    return {
      id: c.id,
      kind: c.kind,
      name: c.name,
      fbName: c.fb_name ?? null,
      businessId: c.fb_business_id,
      appId: c.app_id,
      permissions: c.permissions ?? [],
      // expired by date is also "Expirada" (the campaign creator already blocks by date)
      status: c.status === "ok" && expired(c.token_expires_at) ? "expired" : c.status,
      lastError: cardError(c.last_error),
      lastSyncAt: c.last_sync_at,
      createdAt: c.created_at ?? null,
      accounts: nAccounts.get(c.id) ?? 0,
      pages: nPages.get(c.id) ?? 0,
      appsCount: connApps.length || (c.app_id ? 1 : 0),
      apps: mappedApps,
      proxyMode,
      proxyId: pm?.proxy_id ?? null,
      proxyLabel,
      blockIpLeak: pm?.block_ip_leak ?? true,
      // custom proxy host/port only go to the owner (and passwords never leave the server)
      customProxy: owner && proxyMode === "custom"
        ? {
            protocol: pm?.custom_proxy_protocol ?? "socks5",
            host: pm?.custom_proxy_host ?? "",
            port: pm?.custom_proxy_port ? String(pm.custom_proxy_port) : "",
            country: pm?.custom_proxy_country ?? "",
            hasAuth: Boolean(pm?.custom_proxy_has_auth),
          }
        : null,
    };
  });

  return (
    <ConnectionsView
      rows={rows}
      isOwner={owner}
      error={error}
      name={(member?.name as string | undefined) ?? ""}
      proxies={owner ? allProxies : []}
      proxySettings={proxySettings}
      initialTab={owner && tab === "proxies" ? "proxies" : "perfis"}
    />
  );
}
