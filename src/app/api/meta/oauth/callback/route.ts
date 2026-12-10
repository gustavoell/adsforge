import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import type { ErrorCode } from "@/app/(app)/conexoes/errors";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { decrypt } from "@/lib/crypto";
import { graph } from "@/lib/meta/client";
import { missingPermissions, metaErrorMessage } from "@/lib/meta/errors";
import { exchangeCode, grantedPermissions, PROXY_COOKIE, saveProfile, STATE_COOKIE, verifyState } from "@/lib/meta/oauth";
import { syncAndLog } from "@/lib/meta/run-sync";
import { supabaseStore } from "@/lib/meta/store";
import { getProxySettings, loadConnectionProxyById, prepareConnectionProxyPatch, type ConnectionProxyDbPatch, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxyConfig, ProxySelectionInput } from "@/lib/proxy/types";
import { admin } from "@/lib/supabase/admin";

// Not in PUBLIC in the proxy: the owner is logged in when coming back from Facebook.
export async function GET(request: NextRequest) {
  // the URL only carries a code; the reason a sync failed is shown on the profile card
  const back = (errorCode?: ErrorCode) => {
    const url = new URL("/conexoes", request.url);
    if (errorCode) url.searchParams.set("erro", errorCode);
    return NextResponse.redirect(url);
  };
  const me = await requireMember();
  if (me.role !== "dono") return back("permissao");

  const jar = await cookies();
  const cookieState = jar.get(STATE_COOKIE)?.value;
  const cookieProxy = jar.get(PROXY_COOKIE)?.value;
  jar.delete({ name: STATE_COOKIE, path: "/api/meta/oauth" });
  jar.delete({ name: PROXY_COOKIE, path: "/api/meta/oauth" });
  const q = request.nextUrl.searchParams;
  if (!verifyState(cookieState, q.get("state"))) return back("sessao");
  const code = q.get("code");
  if (q.get("error") || !code) return back("cancelado");

  try {
    const sbAdmin = admin() as unknown as ProxyDbLike;
    let proxy: ProxyConfig | null = null;
    let proxyPatch: ConnectionProxyDbPatch | undefined;

    if (cookieProxy) {
      let parsed: { existingConnectionId?: string } | ProxySelectionInput;
      try {
        parsed = JSON.parse(decrypt(cookieProxy)) as { existingConnectionId?: string } | ProxySelectionInput;
      } catch {
        return back("sessao");
      }
      if ("existingConnectionId" in parsed && parsed.existingConnectionId) {
        proxy = await loadConnectionProxyById(sbAdmin, parsed.existingConnectionId);
        if (proxy && "blocked" in proxy) {
          await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "profile", erro: proxy.blocked } });
          return back("login");
        }
      } else {
        const prep = await prepareConnectionProxyPatch(sbAdmin, parsed as ProxySelectionInput);
        if (!prep.ok) {
          await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "profile", erro: prep.error } });
          return back("login");
        }
        proxy = prep.config;
        proxyPatch = prep.patch;
      }
    } else {
      const settings = await getProxySettings(sbAdmin);
      if (settings.blockIpLeak) {
        await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "profile", erro: "Bloqueado para evitar vazamento de IP." } });
        return back("login");
      }
    }

    const { token, expiresAt } = await exchangeCode(code, { proxy });
    // without the required permissions publishing would break later: don't save
    const f = missingPermissions(await grantedPermissions(token, undefined, { proxy }));
    if (f.length) {
      await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "profile", faltam: f } });
      return back("permissoes");
    }
    const fb = await graph<{ id: string; name: string }>(token, "me", { params: { fields: "id,name" }, proxy });
    const db = supabaseStore();
    const c = await saveProfile({ fbUserId: fb.id, name: fb.name, token, expiresAt, createdBy: me.userId, proxyPatch }, db);
    await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: c.id, result: "ok", detail: { tipo: "profile" } });
    return back((await syncAndLog(c.id)) ? "sync" : undefined);
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "profile", erro: metaErrorMessage(e) } });
    return back("login");
  }
}
