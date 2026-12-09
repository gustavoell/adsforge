import { z } from "zod";
import { httpUrl } from "@/lib/presets";

/**
 * Locales oficiais suportados pela Meta para anúncios dinâmicos multilíngues
 * (`asset_feed_spec.asset_customization_rules[].customization_spec.locales`).
 */
export const META_LOCALES = [
  { code: "pt_BR", label: "Português (Brasil)" },
  { code: "pt_PT", label: "Português (Portugal)" },
  { code: "en_US", label: "Inglês (EUA)" },
  { code: "en_GB", label: "Inglês (Reino Unido)" },
  { code: "es_LA", label: "Espanhol (América Latina)" },
  { code: "es_ES", label: "Espanhol (Espanha)" },
  { code: "fr_FR", label: "Francês (França)" },
  { code: "fr_CA", label: "Francês (Canadá)" },
  { code: "de_DE", label: "Alemão (Alemanha)" },
  { code: "it_IT", label: "Italiano (Itália)" },
  { code: "nl_NL", label: "Holandês (Países Baixos)" },
  { code: "ja_JP", label: "Japonês" },
  { code: "ko_KR", label: "Coreano" },
  { code: "zh_CN", label: "Chinês (Simplificado)" },
  { code: "zh_TW", label: "Chinês (Tradicional)" },
  { code: "ar_AR", label: "Árabe" },
  { code: "ru_RU", label: "Russo" },
  { code: "tr_TR", label: "Turco" },
  { code: "pl_PL", label: "Polonês" },
] as const;

export type MetaLocaleCode = (typeof META_LOCALES)[number]["code"];

export const META_LOCALE_CODES = META_LOCALES.map((l) => l.code) as [MetaLocaleCode, ...MetaLocaleCode[]];

const LOCALE_LABELS: Record<string, string> = Object.fromEntries(META_LOCALES.map((l) => [l.code, l.label]));

export const localeLabel = (code: string): string => LOCALE_LABELS[code] ?? code;

export const localeCodeSchema = z.enum(META_LOCALE_CODES, { error: "Idioma não suportado pela Meta." });

export const languageTranslationSchema = z.object({
  locale: localeCodeSchema,
  primaryText: z.string().trim().min(1, "Informe o texto principal da tradução.").max(5000, "Texto principal longo demais."),
  headline: z.string().trim().min(1, "Informe o título da tradução.").max(255, "Título longo demais."),
  description: z.string().trim().max(500, "Descrição longa demais.").optional(),
  url: z.union([z.literal(""), httpUrl]).optional(),
});

export type LanguageTranslation = z.infer<typeof languageTranslationSchema>;

export const languagesConfigSchema = z
  .object({
    enabled: z.boolean(),
    defaultLocale: localeCodeSchema,
    translations: z.array(languageTranslationSchema).max(20, "Máximo de 20 traduções por anúncio."),
  })
  .superRefine((cfg, ctx) => {
    if (!cfg.enabled) return;
    if (cfg.translations.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Adicione ao menos uma tradução ou desative o recurso de Idiomas.",
        path: ["translations"],
      });
    }
    const seen = new Set<string>();
    cfg.translations.forEach((tr, i) => {
      if (tr.locale === cfg.defaultLocale) {
        ctx.addIssue({
          code: "custom",
          message: `O idioma ${localeLabel(tr.locale)} já é o idioma padrão.`,
          path: ["translations", i, "locale"],
        });
      }
      if (seen.has(tr.locale)) {
        ctx.addIssue({
          code: "custom",
          message: `O idioma ${localeLabel(tr.locale)} está duplicado nas traduções.`,
          path: ["translations", i, "locale"],
        });
      }
      seen.add(tr.locale);
    });
  });

export type LanguagesConfig = z.infer<typeof languagesConfigSchema>;

export type MultilingualMediaInput =
  | { kind: "image"; hash: string }
  | { kind: "video"; videoId: string; thumbnailUrl?: string; thumbnailHash?: string };

export type MultilingualFeedInput = {
  media: MultilingualMediaInput;
  defaultLocale: MetaLocaleCode;
  defaultTexts: {
    primaryTexts: string[];
    headlines: string[];
    descriptions: string[];
    url: string;
    displayLink?: string;
    cta: string;
  };
  translations: LanguageTranslation[];
};

export type MultilingualAssetFeedSpec = {
  ad_formats: ("SINGLE_IMAGE" | "SINGLE_VIDEO")[];
  optimization_type: "LANGUAGE";
  images?: { hash: string }[];
  videos?: { video_id: string; thumbnail_url?: string; thumbnail_hash?: string }[];
  bodies?: { text: string; adlabels: { name: string }[] }[];
  titles?: { text: string; adlabels: { name: string }[] }[];
  descriptions?: { text: string; adlabels: { name: string }[] }[];
  link_urls: { website_url: string; display_url?: string; adlabels: { name: string }[] }[];
  call_to_action_types: string[];
  asset_customization_rules: Record<string, unknown>[];
};

const labelName = (locale: string, slot: "body" | "title" | "desc" | "url") => `lang_${locale}_${slot}`;

/**
 * Monta o `asset_feed_spec` multilíngue oficial da Meta Graph API (v27.0)
 * com `ad_formats`, `optimization_type: "LANGUAGE"` e `asset_customization_rules`
 * mapeando cada `adlabel` para seu respectivo `customization_spec.locales`.
 */
export function buildMultilingualAssetFeedSpec(input: MultilingualFeedInput): MultilingualAssetFeedSpec {
  const { media, defaultLocale, defaultTexts, translations } = input;
  const defBody = labelName(defaultLocale, "body");
  const defTitle = labelName(defaultLocale, "title");
  const defDesc = labelName(defaultLocale, "desc");
  const defUrl = labelName(defaultLocale, "url");

  const defaultBodies = defaultTexts.primaryTexts.map((s) => s.trim()).filter(Boolean);
  const defaultHeadlines = defaultTexts.headlines.map((s) => s.trim()).filter(Boolean);
  const defaultDescriptions = defaultTexts.descriptions.map((s) => s.trim()).filter(Boolean);

  const bodies = [
    ...defaultBodies.map((text) => ({ text, adlabels: [{ name: defBody }] })),
    ...translations.map((tr) => ({
      text: tr.primaryText.trim(),
      adlabels: [{ name: labelName(tr.locale, "body") }],
    })),
  ];

  const titles = [
    ...defaultHeadlines.map((text) => ({ text, adlabels: [{ name: defTitle }] })),
    ...translations.map((tr) => ({
      text: tr.headline.trim(),
      adlabels: [{ name: labelName(tr.locale, "title") }],
    })),
  ];

  const descriptions = [
    ...defaultDescriptions.map((text) => ({ text, adlabels: [{ name: defDesc }] })),
    ...translations.flatMap((tr) => {
      const text = tr.description?.trim();
      return text ? [{ text, adlabels: [{ name: labelName(tr.locale, "desc") }] }] : [];
    }),
  ];

  const display = defaultTexts.displayLink?.trim();
  const link_urls = [
    {
      website_url: defaultTexts.url,
      ...(display ? { display_url: display } : {}),
      adlabels: [{ name: defUrl }],
    },
    ...translations.flatMap((tr) => {
      const site = tr.url?.trim();
      if (!site || site === defaultTexts.url) return [];
      return [{
        website_url: site,
        ...(display ? { display_url: display } : {}),
        adlabels: [{ name: labelName(tr.locale, "url") }],
      }];
    }),
  ];

  const defaultRule: Record<string, unknown> = {
    customization_spec: { locales: [defaultLocale] },
    is_default: true,
    ...(defaultBodies.length ? { body_label: { name: defBody } } : {}),
    ...(defaultHeadlines.length ? { title_label: { name: defTitle } } : {}),
    ...(defaultDescriptions.length ? { description_label: { name: defDesc } } : {}),
    link_url_label: { name: defUrl },
  };

  const translationRules = translations.map((tr) => {
    const hasCustomUrl = !!tr.url?.trim() && tr.url.trim() !== defaultTexts.url;
    const hasDesc = !!tr.description?.trim();
    return {
      customization_spec: { locales: [tr.locale] },
      is_default: false,
      body_label: { name: labelName(tr.locale, "body") },
      title_label: { name: labelName(tr.locale, "title") },
      ...(hasDesc ? { description_label: { name: labelName(tr.locale, "desc") } } : {}),
      link_url_label: { name: hasCustomUrl ? labelName(tr.locale, "url") : defUrl },
    };
  });

  return {
    ad_formats: [media.kind === "video" ? "SINGLE_VIDEO" : "SINGLE_IMAGE"],
    optimization_type: "LANGUAGE",
    ...(media.kind === "image"
      ? { images: [{ hash: media.hash }] }
      : { videos: [{ video_id: media.videoId, ...(media.thumbnailHash ? { thumbnail_hash: media.thumbnailHash } : media.thumbnailUrl ? { thumbnail_url: media.thumbnailUrl } : {}) }] }),
    ...(bodies.length ? { bodies } : {}),
    ...(titles.length ? { titles } : {}),
    ...(descriptions.length ? { descriptions } : {}),
    link_urls,
    call_to_action_types: [defaultTexts.cta],
    asset_customization_rules: [defaultRule, ...translationRules],
  };
}
