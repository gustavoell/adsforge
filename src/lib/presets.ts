import { z } from "zod";

export type NamingPreset = { campaign: string; adset: string; ad: string; seqStart?: string; custom?: Record<string, string> };
export type TextPreset = { primaryTexts: string[]; headlines: string[]; descriptions: string[]; url: string; displayLink?: string; cta: string };
export type TargetingPreset = Record<string, unknown>; // bloco `targeting` da Meta

export const namingPresetSchema = z.object({
  campaign: z.string().min(1), adset: z.string(), ad: z.string(), // adset vazio = "[criativo]_CJ01"; ad vazio = nome do criativo (expand.ts)
  seqStart: z.string().regex(/^\d{1,9}$/, "Início inválido").optional(),
  custom: z.record(z.string().regex(/^[a-z0-9_]{1,20}$/), z.string().max(100)).optional(),
});
// sem esquema e com cara de domínio ("www.site.com", que o passo 4 aceita) ganha https://; "abc" e "ftp://x" continuam recusados
const semEsquema = (v: string) => !/^[a-z][a-z\d+.-]*:\/\//i.test(v) && /^[^\s/:?#]+\.[^\s/:?#]/.test(v);
// aqui e não no bulk/schema.ts: ele já importa este arquivo, e o inverso viraria import circular
export const httpUrl = z.preprocess((v) => (typeof v === "string" && semEsquema(v) ? `https://${v}` : v), z.string().regex(/^https?:\/\/\S+$/, "Informe uma URL começando com http:// ou https://"));
const lista = z.array(z.string().trim().min(1));
export const textPresetSchema = z.object({
  primaryTexts: lista,
  headlines: lista,
  descriptions: lista,
  url: httpUrl,
  displayLink: z.string().trim().optional(),
  cta: z.string().trim().min(1),
});
export const targetingPresetSchema = z.record(z.string(), z.unknown());
export const campaignPresetSchema = z.record(z.string(), z.unknown()); // BulkConfig parcial: definido na Task 7

export const presetSchemas = {
  naming: namingPresetSchema,
  text: textPresetSchema,
  targeting: targetingPresetSchema,
  campaign: campaignPresetSchema,
} as const;
export type PresetKind = keyof typeof presetSchemas;
