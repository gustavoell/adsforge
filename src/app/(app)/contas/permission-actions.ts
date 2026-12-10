"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graph, graphPaged, MetaError } from "@/lib/meta/client";
import { metaErrorMessage } from "@/lib/meta/errors";
import { createClient } from "@/lib/supabase/server";

// Ad Accounts › Grant permission in bulk (owner only): gives a BM user access to the selected accounts.
// Doc: POST /act_{id}/assigned_users with user (ID of the business or system user) and tasks.
// https://developers.facebook.com/docs/marketing-api/reference/ad-account/assigned_users/

type Fail = { ok: false; error: string };
export type BmUser = { id: string; name: string; detail: string };
export type AccountResult = { id: string; name: string; ok: boolean; error?: string };

export type AccessLevel = "admin" | "anunciante" | "analista";
// Meta requires the full hierarchy: whoever manages also advertises and analyzes
const TASKS: Record<AccessLevel, string[]> = { admin: ["MANAGE", "ADVERTISE", "ANALYZE"], anunciante: ["ADVERTISE", "ANALYZE"], analista: ["ANALYZE"] };

const ids = z.array(z.uuid()).min(1).max(100);
const MAX = 100;

async function ownerOnly() {
  const me = await requireMember(); // outside the try: redirect() must not be swallowed
  return me.role === "dono" ? me : null;
}

// BM of the selected accounts (read during sync); the user ID is only valid within one BM, so there must be only one
async function accountsBm(accountIds: string[]) {
  const { data } = await (await createClient()).from("ad_accounts").select("id,fb_business_id").in("id", accountIds);
  const bms = new Set((data ?? []).map((a) => a.fb_business_id as string | null));
  if ((data ?? []).length !== accountIds.length) return "Conta não encontrada.";
  if (bms.has(null)) return "Há conta sem BM conhecida: sincronize as contas (menu ⋯ › Sincronizar) e tente de novo.";
  if (bms.size > 1) return "As contas marcadas são de BMs diferentes. Libere uma BM por vez.";
  return [...bms][0] as string;
}

export async function bmUsers(accountIds: string[]): Promise<{ ok: true; bmId: string; users: BmUser[] } | Fail> {
  const me = await ownerOnly();
  if (!me) return { ok: false, error: "Só o dono pode liberar permissões." };
  const p = ids.safeParse(accountIds);
  if (!p.success) return { ok: false, error: "Seleção inválida." };
  const bm = await accountsBm(p.data);
  if (!bm.match(/^\d+$/)) return { ok: false, error: bm };
  const t = await accountToken(p.data[0], me, true);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const o = { appSecret: t.appSecret, proxy: t.proxy };
    const [people, system] = await Promise.all([
      graphPaged<{ id: string; name?: string; email?: string; role?: string }>(t.token, `${bm}/business_users`, { fields: "id,name,email,role", limit: 100 }, o),
      graphPaged<{ id: string; name?: string; role?: string }>(t.token, `${bm}/system_users`, { fields: "id,name,role", limit: 100 }, o),
    ]);
    const users = [
      ...people.map((u) => ({ id: u.id, name: u.name ?? u.id, detail: u.email ?? "Pessoa" })),
      ...system.map((u) => ({ id: u.id, name: u.name ?? u.id, detail: "Usuário do sistema" })),
    ];
    return { ok: true, bmId: bm, users };
  } catch (e) {
    return { ok: false, error: metaErrorMessage(e, "Não deu para ler os usuários da BM.") };
  }
}

const grantSchema = z.object({ accountIds: ids, user: z.string().regex(/^\d{5,25}$/), level: z.enum(["admin", "anunciante", "analista"]) });

export async function grantPermission(input: { accountIds: string[]; user: string; level: AccessLevel }): Promise<{ ok: true; results: AccountResult[] } | Fail> {
  const me = await ownerOnly();
  if (!me) return { ok: false, error: "Só o dono pode liberar permissões." };
  const p = grantSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Escolha o usuário e o nível de acesso." };
  const unique = [...new Set(p.data.accountIds)].slice(0, MAX);
  const bm = await accountsBm(unique);
  if (!bm.match(/^\d+$/)) return { ok: false, error: bm };
  const { data: accounts } = await (await createClient()).from("ad_accounts").select("id,name,nickname").in("id", unique);
  const names = new Map((accounts ?? []).map((c) => [c.id as string, (c.nickname as string | null) || (c.name as string)]));
  const results: AccountResult[] = [];
  // one account at a time; an error in one does not stop the others
  for (const id of unique) {
    const name = names.get(id) ?? id;
    const t = await accountToken(id, me, true);
    if (typeof t === "string") { results.push({ id, name, ok: false, error: t }); continue; }
    try {
      await graph(t.token, `act_${t.fb.replace(/^act_/, "")}/assigned_users`, { method: "POST", appSecret: t.appSecret, proxy: t.proxy, params: { user: p.data.user, tasks: TASKS[p.data.level] } });
      results.push({ id, name, ok: true });
    } catch (e) {
      // metaErrorMessage's generic "invalid" talks about token and App ID; here the usual reason is the user not being in the account's BM
      results.push({ id, name, ok: false, error: e instanceof MetaError && e.kind === "invalid" ? "O Facebook recusou: confira se o usuário faz parte da BM dona desta conta." : metaErrorMessage(e) });
    }
  }
  const failures = results.filter((r) => !r.ok).length;
  await logActivity({
    action: "conta.liberar_permissao", targetType: "ad_account", targetId: unique.length === 1 ? unique[0] : undefined, result: failures ? "erro" : "ok",
    detail: { bm, usuario: p.data.user, nivel: p.data.level, total: unique.length, falhas: failures },
  });
  return { ok: true, results };
}
