"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountBlock } from "@/lib/bulk/plan";
import {
  buildControlledTestPlan, buildStatusPatch, CONTROLLED_TEST_OBJECTIVES, MAX_OPERATIONAL_NOTE,
  normalizeOperationalNote, type OperationalStatusKind,
} from "@/lib/accounts";
import { MAX_NICKNAMES } from "@/lib/csv";
import { accountToken } from "@/lib/meta/account-token";
import { graph, MetaError } from "@/lib/meta/client";
import { syncAndLog } from "@/lib/meta/run-sync";
import { buildSetupChecklist, summarizeSetup, type SetupData } from "@/lib/meta/setup-rules";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// organizational data: only the owner edits, re-checked on the server
async function requireOwner() {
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

export async function editAccount(fd: FormData) {
  await requireOwner();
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

// selection bar: archive/unarchive or change the origin of several accounts at once
const bulkSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(1000),
  archived: z.boolean().optional(),
  ownership: z.enum(["propria", "cliente", "indefinida"]).optional(),
}).refine((p) => p.archived !== undefined || p.ownership !== undefined);

export async function editAccounts(input: { ids: string[]; archived?: boolean; ownership?: "propria" | "cliente" | "indefinida" }): Promise<Res> {
  await requireOwner();
  const p = bulkSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Seleção inválida." };
  const { ids, ...patch } = p.data;
  let error: unknown = null;
  // in(...) goes in the URL: chunks of 150 ids
  for (let i = 0; i < ids.length && !error; i += 150) ({ error } = await admin().from("ad_accounts").update(patch).in("id", ids.slice(i, i + 150)));
  await logActivity({ action: "conta.editar", targetType: "ad_account", result: error ? "erro" : "ok", detail: { ...patch, contas: ids.length } });
  revalidatePath("/contas");
  if (error) return { ok: false, error: "Não foi possível salvar." };
  return { ok: true, msg: `${ids.length} ${ids.length === 1 ? "conta atualizada" : "contas atualizadas"}.` };
}

// updates the nickname of the accounts whose ID (with or without act_) matches; the rest is counted and returned
const nicknamesSchema = z.array(z.object({ id: z.string().regex(/^\d{3,25}$/), nickname: z.string().trim().min(1).max(80) })).min(1).max(MAX_NICKNAMES);

export async function importNicknames(input: { id: string; nickname: string }[]): Promise<Res> {
  await requireOwner();
  const p = nicknamesSchema.safeParse(input);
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
    const { error: e } = await db.from("ad_accounts").update({ nickname: r.nickname }).eq("id", id);
    if (!e) updated++;
  }
  await logActivity({ action: "conta.importar_apelidos", targetType: "ad_account", result: updated ? "ok" : "erro", detail: { atualizadas: updated, nao_encontradas: missing.length } });
  revalidatePath("/contas");
  if (!updated) return { ok: false, error: "Nenhuma conta do arquivo foi encontrada." };
  return { ok: true, msg: `${updated} ${updated === 1 ? "conta atualizada" : "contas atualizadas"}${missing.length ? `; ${missing.length} ID(s) não encontrados` : ""}.` };
}

// syncs all connections (owner); keeps going even if one fails and summarizes the errors
export async function syncAllAccounts(): Promise<Res> {
  await requireOwner();
  const { data } = await admin().from("connections").select("id");
  const errors: string[] = [];
  for (const c of data ?? []) {
    const e = await syncAndLog(c.id as string);
    if (e) errors.push(e);
  }
  revalidatePath("/contas");
  revalidatePath("/paginas");
  revalidatePath("/conexoes");
  if (errors.length) return { ok: false, error: `${errors.length} de ${data?.length ?? 0} perfis falharam: ${errors[0]}` };
  return { ok: true, msg: "Sincronização concluída." };
}

// ---- Tested / Warmed operational control (owner or manager with canAct) ----

async function requireWriterAccounts(ids: string[]) {
  const me = await requireMember();
  if (me.role === "visualizador") return "Você não tem permissão para esta ação.";
  if (ids.some((id) => !canAct(me.role, id, me.allowedAccountIds))) return "Sem permissão em uma ou mais contas selecionadas.";
  return me;
}

const operationalStatusSchema = z.object({
  ids: z.array(z.uuid()).min(1, "Selecione ao menos uma conta.").max(1000),
  kind: z.enum(["testada", "aquecida"]),
  active: z.boolean(),
  note: z.string().max(MAX_OPERATIONAL_NOTE, `A nota deve ter no máximo ${MAX_OPERATIONAL_NOTE} caracteres.`).nullable().optional(),
});

export async function updateAccountsOperationalStatus(input: {
  ids: string[]; kind: OperationalStatusKind; active: boolean; note?: string | null;
}): Promise<Res> {
  const p = operationalStatusSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ids = [...new Set(p.data.ids)];
  const me = await requireWriterAccounts(ids);
  if (typeof me === "string") return { ok: false, error: me };

  const patch = buildStatusPatch(p.data.kind, p.data.active, p.data.note);
  const db = admin();
  let error: unknown = null;
  for (let i = 0; i < ids.length && !error; i += 150) {
    ({ error } = await db.from("ad_accounts").update(patch).in("id", ids.slice(i, i + 150)));
  }
  const note = normalizeOperationalNote(p.data.note);
  await logActivity({
    action: p.data.kind === "testada" ? "conta.testada" : "conta.aquecida",
    targetType: "ad_account",
    targetId: ids.length === 1 ? ids[0] : undefined,
    result: error ? "erro" : "ok",
    detail: { active: p.data.active, contas: ids.length, ...(note ? { nota: note } : {}) },
  });
  revalidatePath("/contas");
  if (error) return { ok: false, error: "Não foi possível atualizar o registro operacional." };
  const label = p.data.kind === "testada"
    ? (p.data.active ? "testada" : "não testada")
    : (p.data.active ? "aquecida" : "não aquecida");
  return { ok: true, msg: `${ids.length} ${ids.length === 1 ? "conta marcada" : "contas marcadas"} como ${label}.` };
}

const verifyTestSchema = z.object({
  ids: z.array(z.uuid()).min(1, "Selecione ao menos uma conta.").max(50, "Verifique no máximo 50 contas por vez."),
  note: z.string().max(MAX_OPERATIONAL_NOTE, `A nota deve ter no máximo ${MAX_OPERATIONAL_NOTE} caracteres.`).nullable().optional(),
});

export type VerifyTestRes =
  | { ok: true; approved: number; attention: number; failures: number; msg: string }
  | { ok: false; error: string };

/** Queries Meta (setup, payment method, pixels and pages) and records the account as tested when approved. */
export async function verifyAndRecordAccountTests(input: { ids: string[]; note?: string | null }): Promise<VerifyTestRes> {
  const p = verifyTestSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ids = [...new Set(p.data.ids)];
  const me = await requireWriterAccounts(ids);
  if (typeof me === "string") return { ok: false, error: me };

  const sb = await createClient();
  const db = admin();
  const note = normalizeOperationalNote(p.data.note);
  let approved = 0, attention = 0, failures = 0;

  for (const id of ids) {
    const t = await accountToken(id, me, true);
    if (typeof t === "string") { failures++; continue; }
    const act = `act_${t.fb.replace(/^act_/, "")}`;
    try {
      const { data: a } = await sb.from("ad_accounts").select("connection_id").eq("id", id).maybeSingle();
      const { count } = await sb.from("pages").select("id", { count: "exact", head: true }).eq("connection_id", a?.connection_id ?? "");
      const [acc, pixels] = await Promise.all([
        graph<Omit<SetupData, "pixels" | "pages">>(t.token, act, {
          appSecret: t.appSecret, proxy: t.proxy,
          params: { fields: "account_status,disable_reason,funding_source_details,currency,timezone_name,spend_cap,amount_spent" },
        }),
        graph<{ data?: unknown[] }>(t.token, `${act}/adspixels`, {
          appSecret: t.appSecret, proxy: t.proxy, params: { fields: "id", limit: 25 },
        }).then((r) => r.data?.length ?? 0).catch(() => null),
      ]);
      const items = buildSetupChecklist({ ...acc, pixels, pages: count ?? 0 });
      const status = summarizeSetup(items);
      const now = new Date().toISOString();
      const patch: Record<string, unknown> = {
        setup_status: status, setup_checked_at: now, setup_pages: count ?? 0, setup_pixels: pixels,
      };
      if (status === "ok") {
        Object.assign(patch, buildStatusPatch("testada", true, note ?? "Setup verificado e aprovado na Meta", now));
        approved++;
      } else {
        attention++;
      }
      await db.from("ad_accounts").update(patch).eq("id", id);
    } catch (e) {
      if (e instanceof MetaError || e instanceof Error) failures++;
    }
  }

  await logActivity({
    action: "conta.verificar_teste",
    targetType: "ad_account",
    targetId: ids.length === 1 ? ids[0] : undefined,
    result: failures === ids.length ? "erro" : "ok",
    detail: { contas: ids.length, aprovadas: approved, atencao: attention, falhas: failures },
  });
  revalidatePath("/contas");

  if (failures === ids.length) return { ok: false, error: "Não foi possível verificar as contas selecionadas na Meta." };
  const parts = [`${approved} ${approved === 1 ? "aprovada" : "aprovadas"} como testada`];
  if (attention) parts.push(`${attention} com atenção`);
  if (failures) parts.push(`${failures} com falha`);
  return { ok: true, approved, attention, failures, msg: `Verificação concluída: ${parts.join(", ")}.` };
}

const testCampaignSchema = z.object({
  ids: z.array(z.uuid()).min(1, "Selecione ao menos uma conta.").max(50, "Selecione no máximo 50 contas por lote de teste."),
  kind: z.enum(["testada", "aquecida"]),
  campaignName: z.string().trim().max(120, "Nome da campanha: máximo 120 caracteres.").optional(),
  objective: z.enum(CONTROLLED_TEST_OBJECTIVES).optional(),
  // safety: requires PAUSED in this flow; never publishes as active automatically
  activateOnPublish: z.literal(false).optional(),
});

export type TestCampaignRes = { ok: true; jobId: string; msg: string } | { ok: false; error: string };

/** Enqueues a controlled campaign in PAUSED flagged with is_warmup_test = true for technical validation. */
export async function enqueueAccountTestCampaign(input: {
  ids: string[]; kind: OperationalStatusKind; campaignName?: string; objective?: (typeof CONTROLLED_TEST_OBJECTIVES)[number]; activateOnPublish?: boolean;
}): Promise<TestCampaignRes> {
  if (input.activateOnPublish) return { ok: false, error: "Campanhas de teste/aquecimento pelas Contas devem ser criadas sempre pausadas (PAUSED)." };
  const p = testCampaignSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ids = [...new Set(p.data.ids)];
  const me = await requireWriterAccounts(ids);
  if (typeof me === "string") return { ok: false, error: me };

  const sb = await createClient();
  const { data: accts, error: e0 } = await sb.from("ad_accounts").select("id,name,nickname,connection_id,status,archived").in("id", ids);
  if (e0) return { ok: false, error: "Não foi possível ler as contas selecionadas." };

  const accounts: { id: string; name: string }[] = [];
  for (const id of ids) {
    const a = accts?.find((x) => x.id === id);
    const reason = a ? accountBlock(a, true) : "Conta não encontrada";
    if (reason) return { ok: false, error: `${a?.name ?? id}: ${reason}.` };
    accounts.push({ id, name: (a!.nickname as string | null) || (a!.name as string) });
  }

  const jobId = randomUUID();
  const plan = buildControlledTestPlan(jobId, accounts, { kind: p.data.kind, campaignName: p.data.campaignName, objective: p.data.objective, newId: randomUUID });

  const { error: eJob } = await sb.from("bulk_jobs").insert({
    id: jobId,
    name: plan.jobName,
    config: plan.config,
    status: "publishing",
    publishing_at: new Date().toISOString(),
    created_by: me.userId,
    is_warmup_test: true,
  });
  if (eJob) return { ok: false, error: "Não foi possível criar o lote de teste na fila." };

  const { error: eItems } = await admin().from("bulk_items").insert(plan.items);
  if (eItems) {
    await sb.from("bulk_jobs").update({ status: "canceled" }).eq("id", jobId);
    return { ok: false, error: "Não foi possível enfileirar os itens de teste." };
  }

  const { error: eQueue } = await sb.from("bulk_jobs").update({ status: "queued", total: plan.items.length }).eq("id", jobId).eq("status", "publishing");
  if (eQueue) return { ok: false, error: "Os itens foram gravados, mas o lote não pôde entrar na fila." };

  await logActivity({
    action: "conta.campanha_teste",
    targetType: "bulk_job",
    targetId: jobId,
    result: "ok",
    detail: { contas: accounts.length, kind: p.data.kind, objective: plan.config.objective, status: "PAUSED" },
  });
  revalidatePath("/fila");
  revalidatePath("/contas");
  return { ok: true, jobId, msg: `Lote de teste enfileirado em PAUSED para ${accounts.length} ${accounts.length === 1 ? "conta" : "contas"}.` };
}
