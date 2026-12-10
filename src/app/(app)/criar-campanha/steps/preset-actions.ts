"use server";
import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { presetSchemas } from "@/lib/presets";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true; id: string } | { ok: false; error: string };
const nameSchema = z.string().trim().min(1).max(200); // 200 = the "Salvar texto" field; the other dialogs limit it in the field itself
const isSmall = (d: unknown) => JSON.stringify(d).length < 50_000;

// saves the preset without leaving the screen (the /presets actions redirect); owner/manager, RLS double-checks
async function insertPreset(kind: "campaign" | "targeting" | "text", input: { name: string; data: unknown }, schema: z.ZodType, invalidMessage: string, extra?: string): Promise<Result> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Sem permissão." };
  const p = z.object({ name: nameSchema, data: schema.refine(isSmall) }).safeParse(input);
  if (!p.success) return { ok: false, error: invalidMessage };
  const { data, error } = await (await createClient()).from("presets").insert({ kind, name: p.data.name, data: p.data.data, created_by: me.userId }).select("id").single();
  await logActivity({ action: "preset.criar", targetType: "preset", targetId: data?.id, result: error ? "erro" : "ok", detail: { kind, name: p.data.name } });
  if (error || !data) return { ok: false, error: "Não foi possível salvar o preset." };
  revalidatePath("/presets");
  if (extra) revalidatePath(extra);
  refresh(); // the wizard's menus already list the new preset
  return { ok: true, id: data.id as string };
}

// the wizard's "Salvar Preset" (campaign fields)
export async function saveCampaignPreset(input: { name: string; data: Record<string, unknown> }): Promise<Result> {
  return insertPreset("campaign", input, presetSchemas.campaign, "Informe o nome do preset.");
}

// the Target Audience's "Salvar preset": the current targeting becomes a saved audience ('targeting' preset)
export async function saveTargetingPreset(input: { name: string; data: Record<string, unknown> }): Promise<Result> {
  return insertPreset("targeting", input, presetSchemas.targeting, "Informe o nome do preset.", "/publicos");
}

// the Ads step's "Salvar texto": current texts, URL and CTA ('text' preset, the same as /presets)
export async function saveTextPreset(input: { name: string; data: unknown }): Promise<Result> {
  return insertPreset("text", input, presetSchemas.text, "Informe o nome e uma URL de destino válida para salvar o texto.");
}
