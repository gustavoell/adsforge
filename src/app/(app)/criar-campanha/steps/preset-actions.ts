"use server";
import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { presetSchemas } from "@/lib/presets";
import { createClient } from "@/lib/supabase/server";

type Resultado = { ok: true; id: string } | { ok: false; error: string };
const nome = z.string().trim().min(1).max(200); // 200 = campo do "Salvar texto"; os outros diálogos limitam no próprio campo
const pequeno = (d: unknown) => JSON.stringify(d).length < 50_000;

// grava o preset sem sair da tela (as actions de /presets redirecionam); dono/gestor, o RLS reconfere
async function gravar(kind: "campaign" | "targeting" | "text", input: { name: string; data: unknown }, schema: z.ZodType, invalido: string, extra?: string): Promise<Resultado> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Sem permissão." };
  const p = z.object({ name: nome, data: schema.refine(pequeno) }).safeParse(input);
  if (!p.success) return { ok: false, error: invalido };
  const { data, error } = await (await createClient()).from("presets").insert({ kind, name: p.data.name, data: p.data.data, created_by: me.userId }).select("id").single();
  await logActivity({ action: "preset.criar", targetType: "preset", targetId: data?.id, result: error ? "erro" : "ok", detail: { kind, name: p.data.name } });
  if (error || !data) return { ok: false, error: "Não foi possível salvar o preset." };
  revalidatePath("/presets");
  if (extra) revalidatePath(extra);
  refresh(); // os menus do assistente já listam o preset novo
  return { ok: true, id: data.id as string };
}

// "Salvar Preset" do assistente (campos de campanha)
export async function salvarPresetCampanha(input: { name: string; data: Record<string, unknown> }): Promise<Resultado> {
  return gravar("campaign", input, presetSchemas.campaign, "Informe o nome do preset.");
}

// "Salvar preset" do Público-Alvo: a segmentação atual vira público salvo (preset 'targeting')
export async function salvarPresetSegmentacao(input: { name: string; data: Record<string, unknown> }): Promise<Resultado> {
  return gravar("targeting", input, presetSchemas.targeting, "Informe o nome do preset.", "/publicos");
}

// "Salvar texto" do passo Anúncios: textos, URL e CTA atuais (preset 'text', o mesmo de /presets)
export async function salvarPresetTexto(input: { name: string; data: unknown }): Promise<Resultado> {
  return gravar("text", input, presetSchemas.text, "Informe o nome e uma URL de destino válida para salvar o texto.");
}
