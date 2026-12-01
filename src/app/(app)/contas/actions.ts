"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { MAX_APELIDOS } from "@/lib/csv";
import { syncAndLog } from "@/lib/meta/run-sync";
import { admin } from "@/lib/supabase/admin";

// dado organizacional: só o dono edita, reconferido no servidor
async function requireDono() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

const schema = z.object({
  id: z.uuid(),
  nickname: z.string().trim().max(80).optional(),
  archived: z.enum(["true", "false"]).optional(),
  ownership: z.enum(["propria", "cliente", "indefinida"]).optional(),
});

export async function editarConta(fd: FormData) {
  await requireDono();
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return;
  const { id, nickname, archived, ownership } = p.data;
  const patch: Record<string, unknown> = {};
  if (nickname !== undefined) patch.nickname = nickname || null;
  if (archived) patch.archived = archived === "true";
  if (ownership) patch.ownership = ownership;
  if (!Object.keys(patch).length) return;
  const { error } = await admin().from("ad_accounts").update(patch).eq("id", id);
  await logActivity({ action: "conta.editar", targetType: "ad_account", targetId: id, result: error ? "erro" : "ok", detail: patch });
  revalidatePath("/contas");
}

export type Res = { ok: true; msg: string } | { ok: false; error: string };

// barra de seleção: arquivar/desarquivar ou trocar a origem de várias contas de uma vez
const massaSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(1000),
  archived: z.boolean().optional(),
  ownership: z.enum(["propria", "cliente", "indefinida"]).optional(),
}).refine((p) => p.archived !== undefined || p.ownership !== undefined);

export async function editarContas(input: { ids: string[]; archived?: boolean; ownership?: "propria" | "cliente" | "indefinida" }): Promise<Res> {
  await requireDono();
  const p = massaSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Seleção inválida." };
  const { ids, ...patch } = p.data;
  let error: unknown = null;
  // in(...) vai na URL: fatias de 150 ids
  for (let i = 0; i < ids.length && !error; i += 150) ({ error } = await admin().from("ad_accounts").update(patch).in("id", ids.slice(i, i + 150)));
  await logActivity({ action: "conta.editar", targetType: "ad_account", result: error ? "erro" : "ok", detail: { ...patch, contas: ids.length } });
  revalidatePath("/contas");
  if (error) return { ok: false, error: "Não foi possível salvar." };
  return { ok: true, msg: `${ids.length} ${ids.length === 1 ? "conta atualizada" : "contas atualizadas"}.` };
}

// atualiza o apelido das contas cujo ID (com ou sem act_) bate; o resto é contado e devolvido
const apelidosSchema = z.array(z.object({ id: z.string().regex(/^\d{3,25}$/), apelido: z.string().trim().min(1).max(80) })).min(1).max(MAX_APELIDOS);

export async function importarApelidos(input: { id: string; apelido: string }[]): Promise<Res> {
  await requireDono();
  const p = apelidosSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Arquivo inválido: use as colunas id e apelido (até 80 caracteres no apelido)." };
  const db = admin();
  const { data, error } = await db.from("ad_accounts").select("id,fb_account_id");
  if (error) return { ok: false, error: "Não foi possível ler as contas." };
  const byFb = new Map((data ?? []).map((a) => [String(a.fb_account_id).replace(/^act_/i, ""), a.id as string]));
  let updated = 0;
  const missing: string[] = [];
  for (const r of p.data) {
    const id = byFb.get(r.id);
    if (!id) { missing.push(r.id); continue; }
    const { error: e } = await db.from("ad_accounts").update({ nickname: r.apelido }).eq("id", id);
    if (!e) updated++;
  }
  await logActivity({ action: "conta.importar_apelidos", targetType: "ad_account", result: updated ? "ok" : "erro", detail: { atualizadas: updated, nao_encontradas: missing.length } });
  revalidatePath("/contas");
  if (!updated) return { ok: false, error: "Nenhuma conta do arquivo foi encontrada." };
  return { ok: true, msg: `${updated} ${updated === 1 ? "conta atualizada" : "contas atualizadas"}${missing.length ? `; ${missing.length} ID(s) não encontrados` : ""}.` };
}

// sincroniza todas as conexões (dono); segue mesmo se uma falhar e resume os erros
export async function sincronizarTodas(): Promise<Res> {
  await requireDono();
  const { data } = await admin().from("connections").select("id");
  const erros: string[] = [];
  for (const c of data ?? []) {
    const e = await syncAndLog(c.id as string);
    if (e) erros.push(e);
  }
  revalidatePath("/contas");
  revalidatePath("/paginas");
  revalidatePath("/conexoes");
  if (erros.length) return { ok: false, error: `${erros.length} de ${data?.length ?? 0} perfis falharam: ${erros[0]}` };
  return { ok: true, msg: "Sincronização concluída." };
}
