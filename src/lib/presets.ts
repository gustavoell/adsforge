import { z } from "zod";

export type NamingPreset = { campaign: string; adset: string; ad: string; seqStart?: string; custom?: Record<string, string> };
export type TextPreset = { primaryTexts: string[]; headlines: string[]; descriptions: string[]; url: string; displayLink?: string; cta: string };
export type TargetingPreset = Record<string, unknown>; // Meta's `targeting` block

export const namingPresetSchema = z.object({
  campaign: z.string().min(1), adset: z.string(), ad: z.string(), // empty adset = "[criativo]_CJ01"; empty ad = creative name (expand.ts)
  seqStart: z.string().regex(/^\d{1,9}$/, "Início inválido").optional(),
  custom: z.record(z.string().regex(/^[a-z0-9_]{1,20}$/), z.string().max(100)).optional(),
});
// no scheme and looks like a domain ("www.site.com", which step 4 accepts) gets https://; "abc" and "ftp://x" are still rejected
const lacksScheme = (v: string) => !/^[a-z][a-z\d+.-]*:\/\//i.test(v) && /^[^\s/:?#]+\.[^\s/:?#]/.test(v);
// here and not in bulk/schema.ts: it already imports this file, and the reverse would be a circular import
export const httpUrl = z.preprocess((v) => (typeof v === "string" && lacksScheme(v) ? `https://${v}` : v), z.string().regex(/^https?:\/\/\S+$/, "Informe uma URL começando com http:// ou https://"));
const textList = z.array(z.string().trim().min(1));
export const textPresetSchema = z.object({
  primaryTexts: textList,
  headlines: textList,
  descriptions: textList,
  url: httpUrl,
  displayLink: z.string().trim().optional(),
  cta: z.string().trim().min(1),
});
export const targetingPresetSchema = z.record(z.string(), z.unknown());
export const campaignPresetSchema = z.record(z.string(), z.unknown()); // partial BulkConfig: defined in Task 7

export const presetSchemas = {
  naming: namingPresetSchema,
  text: textPresetSchema,
  targeting: targetingPresetSchema,
  campaign: campaignPresetSchema,
} as const;
export type PresetKind = keyof typeof presetSchemas;
