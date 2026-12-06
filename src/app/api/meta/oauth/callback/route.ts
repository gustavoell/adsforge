import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import type { CodigoErro } from "@/app/(app)/conexoes/erros";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { decrypt } from "@/lib/crypto";
import { graph } from "@/lib/meta/client";
import { faltando, mensagemMeta } from "@/lib/meta/erros";
import { exchangeCode, grantedPermissions, PROXY_COOKIE, saveProfile, STATE_COOKIE, verifyState } from "@/lib/meta/oauth";
import { syncAndLog } from "@/lib/meta/run-sync";
import { supabaseStore } from "@/lib/meta/store";
import { getProxySettings, loadConnectionProxyById, prepareConnectionProxyPatch, type ConnectionProxyDbPatch, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxyConfig, ProxySelectionInput } from "@/lib/proxy/types";
import { admin } from "@/lib/supabase/admin";

// Não está em PUBLIC no proxy: o dono está logado ao voltar do Facebook.
export async function GET(request: NextRequest) {
  // a URL leva só um código; o motivo de uma sincronização que falhou fica no cartão do perfil
  const back = (erro?: CodigoErro) => {
    const url = new URL("/conexoes", request.url);
    if (erro) url.searchParams.set("erro", erro);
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
    // sem as permissões obrigatórias a publicação quebraria depois: não salva
    const f = faltando(await grantedPermissions(token, undefined, { proxy }));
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
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "profile", erro: mensagemMeta(e) } });
    return back("login");
  }
}
