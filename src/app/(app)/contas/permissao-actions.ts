"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graph, graphPaged, MetaError } from "@/lib/meta/client";
import { mensagemMeta } from "@/lib/meta/erros";
import { createClient } from "@/lib/supabase/server";

// Contas de Anúncio › Liberar permissão em massa (só dono): dá acesso às contas selecionadas a um usuário da BM.
// Doc: POST /act_{id}/assigned_users com user (ID do usuário da empresa ou do sistema) e tasks.
// https://developers.facebook.com/docs/marketing-api/reference/ad-account/assigned_users/

type Fail = { ok: false; error: string };
export type UsuarioBM = { id: string; nome: string; detalhe: string };
export type ResultadoConta = { id: string; nome: string; ok: boolean; erro?: string };

export type Nivel = "admin" | "anunciante" | "analista";
// a Meta exige a hierarquia completa: quem gerencia também anuncia e analisa
const TASKS: Record<Nivel, string[]> = { admin: ["MANAGE", "ADVERTISE", "ANALYZE"], anunciante: ["ADVERTISE", "ANALYZE"], analista: ["ANALYZE"] };

const ids = z.array(z.uuid()).min(1).max(100);
const MAX = 100;

async function soDono() {
  const me = await requireMember(); // fora do try: redirect() não pode ser engolido
  return me.role === "dono" ? me : null;
}

// BM das contas marcadas (lida na sincronização); o ID de usuário vale só dentro de uma BM, então tem de ser uma só
async function bmDasContas(accountIds: string[]) {
  const { data } = await (await createClient()).from("ad_accounts").select("id,fb_business_id").in("id", accountIds);
  const bms = new Set((data ?? []).map((a) => a.fb_business_id as string | null));
  if ((data ?? []).length !== accountIds.length) return "Conta não encontrada.";
  if (bms.has(null)) return "Há conta sem BM conhecida: sincronize as contas (menu ⋯ › Sincronizar) e tente de novo.";
  if (bms.size > 1) return "As contas marcadas são de BMs diferentes. Libere uma BM por vez.";
  return [...bms][0] as string;
}

export async function usuariosDaBM(accountIds: string[]): Promise<{ ok: true; bmId: string; usuarios: UsuarioBM[] } | Fail> {
  const me = await soDono();
  if (!me) return { ok: false, error: "Só o dono pode liberar permissões." };
  const p = ids.safeParse(accountIds);
  if (!p.success) return { ok: false, error: "Seleção inválida." };
  const bm = await bmDasContas(p.data);
  if (!bm.match(/^\d+$/)) return { ok: false, error: bm };
  const t = await accountToken(p.data[0], me, true);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const o = { appSecret: t.appSecret, proxy: t.proxy };
    const [pessoas, sistema] = await Promise.all([
      graphPaged<{ id: string; name?: string; email?: string; role?: string }>(t.token, `${bm}/business_users`, { fields: "id,name,email,role", limit: 100 }, o),
      graphPaged<{ id: string; name?: string; role?: string }>(t.token, `${bm}/system_users`, { fields: "id,name,role", limit: 100 }, o),
    ]);
    const usuarios = [
      ...pessoas.map((u) => ({ id: u.id, nome: u.name ?? u.id, detalhe: u.email ?? "Pessoa" })),
      ...sistema.map((u) => ({ id: u.id, nome: u.name ?? u.id, detalhe: "Usuário do sistema" })),
    ];
    return { ok: true, bmId: bm, usuarios };
  } catch (e) {
    return { ok: false, error: mensagemMeta(e, "Não deu para ler os usuários da BM.") };
  }
}

const liberarSchema = z.object({ accountIds: ids, user: z.string().regex(/^\d{5,25}$/), nivel: z.enum(["admin", "anunciante", "analista"]) });

export async function liberarPermissao(input: { accountIds: string[]; user: string; nivel: Nivel }): Promise<{ ok: true; resultados: ResultadoConta[] } | Fail> {
  const me = await soDono();
  if (!me) return { ok: false, error: "Só o dono pode liberar permissões." };
  const p = liberarSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Escolha o usuário e o nível de acesso." };
  const unicos = [...new Set(p.data.accountIds)].slice(0, MAX);
  const bm = await bmDasContas(unicos);
  if (!bm.match(/^\d+$/)) return { ok: false, error: bm };
  const { data: contas } = await (await createClient()).from("ad_accounts").select("id,name,nickname").in("id", unicos);
  const nomes = new Map((contas ?? []).map((c) => [c.id as string, (c.nickname as string | null) || (c.name as string)]));
  const resultados: ResultadoConta[] = [];
  // uma conta por vez; erro numa não para as outras
  for (const id of unicos) {
    const nome = nomes.get(id) ?? id;
    const t = await accountToken(id, me, true);
    if (typeof t === "string") { resultados.push({ id, nome, ok: false, erro: t }); continue; }
    try {
      await graph(t.token, `act_${t.fb.replace(/^act_/, "")}/assigned_users`, { method: "POST", appSecret: t.appSecret, proxy: t.proxy, params: { user: p.data.user, tasks: TASKS[p.data.nivel] } });
      resultados.push({ id, nome, ok: true });
    } catch (e) {
      // o "invalid" genérico do mensagemMeta fala de token e App ID; aqui o motivo comum é o usuário não estar na BM da conta
      resultados.push({ id, nome, ok: false, erro: e instanceof MetaError && e.kind === "invalid" ? "O Facebook recusou: confira se o usuário faz parte da BM dona desta conta." : mensagemMeta(e) });
    }
  }
  const falhas = resultados.filter((r) => !r.ok).length;
  await logActivity({
    action: "conta.liberar_permissao", targetType: "ad_account", targetId: unicos.length === 1 ? unicos[0] : undefined, result: falhas ? "erro" : "ok",
    detail: { bm, usuario: p.data.user, nivel: p.data.nivel, total: unicos.length, falhas },
  });
  return { ok: true, resultados };
}
