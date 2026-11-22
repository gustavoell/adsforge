import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { graph, MetaError } from "@/lib/meta/client";
import { exchangeCode, saveProfile, STATE_COOKIE, verifyState } from "@/lib/meta/oauth";
import { syncConnection } from "@/lib/meta/sync";
import { supabaseStore } from "@/lib/meta/store";

// Não está em PUBLIC no proxy: o dono está logado ao voltar do Facebook.
export async function GET(request: NextRequest) {
  const back = (erro?: string) => {
    const url = new URL("/conexoes", request.url);
    if (erro) url.searchParams.set("erro", erro);
    return NextResponse.redirect(url);
  };
  const me = await requireMember();
  if (me.role !== "dono") return back("Sem permissão para conectar perfis.");

  const jar = await cookies();
  const cookieState = jar.get(STATE_COOKIE)?.value;
  jar.delete({ name: STATE_COOKIE, path: "/api/meta/oauth" });
  const q = request.nextUrl.searchParams;
  if (!verifyState(cookieState, q.get("state"))) return back("Sessão de login inválida ou expirada. Tente conectar de novo.");
  const code = q.get("code");
  if (q.get("error") || !code) return back("O login com o Facebook foi cancelado.");

  try {
    const { token, expiresAt } = await exchangeCode(code);
    const fb = await graph<{ id: string; name: string }>(token, "me", { params: { fields: "id,name" } });
    const db = supabaseStore();
    const c = await saveProfile({ fbUserId: fb.id, name: fb.name, token, expiresAt, createdBy: me.userId }, db);
    await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: c.id, result: "ok", detail: { tipo: "profile" } });
    try {
      await syncConnection(c.id, { db });
    } catch (e) {
      return back(e instanceof MetaError ? e.userMessage : "Conectado, mas a sincronização falhou.");
    }
    return back();
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "profile" } });
    return back(e instanceof MetaError ? e.userMessage : "Não foi possível concluir o login com o Facebook.");
  }
}
