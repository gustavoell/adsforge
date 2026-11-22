"use server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { MetaError } from "@/lib/meta/client";
import { addSystemUser, buildLoginUrl, STATE_COOKIE } from "@/lib/meta/oauth";
import { supabaseStore } from "@/lib/meta/store";
import { syncConnection } from "@/lib/meta/sync";
import { admin } from "@/lib/supabase/admin";

// toda ação reconfere no servidor que quem chama é dono
async function requireDono() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

function fim(erro?: string): never {
  revalidatePath("/conexoes");
  redirect(erro ? `/conexoes?erro=${encodeURIComponent(erro)}` : "/conexoes");
}

const msg = (e: unknown, padrao: string) => (e instanceof MetaError ? e.userMessage : padrao);

// também serve para reconectar um perfil (o callback reaproveita a conexão do mesmo usuário)
export async function conectarPerfil() {
  await requireDono();
  const state = randomBytes(32).toString("hex");
  (await cookies()).set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/api/meta/oauth",
  });
  redirect(buildLoginUrl(state));
}

// também serve para reconectar: mesmo usuário + BM atualiza o token
export async function adicionarUsuarioSistema(fd: FormData) {
  const me = await requireDono();
  const p = z.object({ token: z.string().trim().min(10), businessId: z.string().trim().regex(/^\d+$/) }).safeParse(Object.fromEntries(fd));
  if (!p.success) fim("Informe o token e o ID da BM (só números).");
  let id: string;
  try {
    const c = await addSystemUser(p.data.token, p.data.businessId, { createdBy: me.userId });
    id = c.id;
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "system_user", erro: msg(e, "falha") } });
    fim(msg(e, "Não foi possível validar o token e a BM.") );
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: id, result: "ok", detail: { tipo: "system_user" } });
  await sincronizarId(id);
  fim();
}

async function sincronizarId(id: string) {
  try {
    const r = await syncConnection(id, { db: supabaseStore() });
    await logActivity({ action: "conexao.sincronizar", targetType: "connection", targetId: id, result: "ok", detail: r });
    return undefined;
  } catch (e) {
    const erro = msg(e, "Falha inesperada na sincronização.");
    await logActivity({ action: "conexao.sincronizar", targetType: "connection", targetId: id, result: "erro", detail: { erro } });
    return erro;
  }
}

export async function sincronizar(fd: FormData) {
  await requireDono();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) fim("Dados inválidos.");
  fim(await sincronizarId(id.data));
}

export async function removerConexao(fd: FormData) {
  await requireDono();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) fim("Dados inválidos.");
  // só a conexão: contas ficam (connection_id vira null) e o histórico é preservado
  const { error } = await admin().from("connections").delete().eq("id", id.data);
  await logActivity({ action: "conexao.remover", targetType: "connection", targetId: id.data, result: error ? "erro" : "ok" });
  fim(error ? "Não foi possível remover a conexão." : undefined);
}
