"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { presetSchemas } from "@/lib/presets";
import { admin } from "@/lib/supabase/admin";

// dono e gestor escrevem; visualizador é só leitura (reconferido aqui, além do RLS)
async function requireWriter() {
  const m = await requireMember();
  if (m.role === "visualizador") throw new Error("Sem permissão");
  return m;
}

const kindSchema = z.enum(["campaign", "naming", "text", "targeting"]);

function fim(kind: string, erro?: string): never {
  revalidatePath("/presets");
  redirect(`/presets?aba=${encodeURIComponent(kindSchema.safeParse(kind).data ?? "naming")}${erro ? `&erro=${encodeURIComponent(erro)}` : ""}`);
}

// 200 = limite do assistente (preset-actions.ts); nomenclatura fica em 80 porque o "Sobrescrever" do construtor reenvia o nome ao salvarNamingPreset
const base = z.object({
  id: z.uuid().optional(),
  kind: z.enum(["naming", "text", "targeting", "campaign"]),
  name: z.string().trim().min(1).max(200),
  data: z.string(),
}).refine((b) => b.kind !== "naming" || b.name.length <= 80);

export async function salvarPreset(fd: FormData) {
  const me = await requireWriter();
  const raw = Object.fromEntries([...fd].filter(([, v]) => v !== ""));
  const b = base.safeParse(raw);
  if (!b.success) fim(String(raw.kind ?? "naming"), "Informe o nome do preset.");
  const { id, kind, name } = b.data;
  let json: unknown;
  try { json = JSON.parse(b.data.data); } catch { fim(kind, "Dados inválidos."); }
  const d = presetSchemas[kind].safeParse(json);
  if (!d.success) fim(kind, "Preencha os campos corretamente (veja o link e o CTA nos textos).");
  const db = admin();
  const { data, error } = id
    ? await db.from("presets").update({ name, data: d.data }).eq("id", id).eq("kind", kind).select("id").single()
    : await db.from("presets").insert({ kind, name, data: d.data, created_by: me.userId }).select("id").single();
  await logActivity({ action: id ? "preset.editar" : "preset.criar", targetType: "preset", targetId: data?.id, result: error ? "erro" : "ok", detail: { kind, name } });
  fim(kind, error ? "Não foi possível salvar o preset." : undefined);
}

export async function excluirPreset(fd: FormData) {
  await requireWriter();
  const p = z.object({ id: z.uuid(), kind: kindSchema }).safeParse(Object.fromEntries(fd));
  if (!p.success) fim("naming", "Dados inválidos.");
  const db = admin();
  const { data: antes } = await db.from("presets").select("name").eq("id", p.data.id).maybeSingle();
  const { error } = await db.from("presets").delete().eq("id", p.data.id);
  await logActivity({ action: "preset.excluir", targetType: "preset", targetId: p.data.id, result: error ? "erro" : "ok", detail: { kind: p.data.kind, name: antes?.name } });
  fim(p.data.kind, error ? "Não foi possível excluir." : undefined);
}

// salva/sobrescreve preset de nomenclatura direto do construtor de nomes (sem redirect)
export async function salvarNamingPreset(input: { id?: string; name: string; data: unknown }): Promise<{ ok: true; id: string; name: string } | { ok: false; error: string }> {
  let me;
  try { me = await requireWriter(); } catch { return { ok: false, error: "Sem permissão." }; }
  const p = z.object({ id: z.uuid().optional(), name: z.string().trim().min(1).max(80), data: presetSchemas.naming }).safeParse(input);
  if (!p.success) return { ok: false, error: "Preencha o nome do preset e os três modelos." };
  const { id, name, data } = p.data;
  const db = admin();
  const { data: row, error } = id
    ? await db.from("presets").update({ name, data }).eq("id", id).eq("kind", "naming").select("id").single()
    : await db.from("presets").insert({ kind: "naming", name, data, created_by: me.userId }).select("id").single();
  await logActivity({ action: id ? "preset.editar" : "preset.criar", targetType: "preset", targetId: row?.id, result: error ? "erro" : "ok", detail: { kind: "naming", name } });
  if (error || !row) return { ok: false, error: "Não foi possível salvar o preset." };
  revalidatePath("/presets");
  return { ok: true, id: row.id, name };
}
