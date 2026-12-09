import { z } from "zod";
import { httpUrl } from "@/lib/presets";

export const AD_CTA_LABELS = {
  LEARN_MORE: "Saiba Mais",
  SHOP_NOW: "Comprar Agora",
  BUY_NOW: "Comprar Agora",
  SIGN_UP: "Cadastrar",
  SUBSCRIBE: "Assinar",
  DOWNLOAD: "Baixar",
  APPLY_NOW: "Candidatar-se Agora",
  CONTACT_US: "Fale Conosco",
  MESSAGE_PAGE: "Enviar Mensagem",
  WHATSAPP_MESSAGE: "Mensagem no WhatsApp",
  GET_OFFER: "Obter Oferta",
  ORDER_NOW: "Pedir Agora",
  BOOK_NOW: "Reservar Agora",
  GET_QUOTE: "Solicitar Orçamento",
  SEE_DETAILS: "Ver Detalhes",
  WATCH_MORE: "Assistir Mais",
} as const;

export type AdCtaCode = keyof typeof AD_CTA_LABELS;

export const AD_CTA_CODES = Object.keys(AD_CTA_LABELS) as [AdCtaCode, ...AdCtaCode[]];

const fbId = z.string().regex(/^\d{5,25}$/, "Identificador da Meta inválido.");

export const corrigirAnuncioSchema = z.object({
  accountId: z.uuid("Conta inválida."),
  adId: fbId,
  name: z.string().trim().min(1, "Informe o nome do anúncio.").max(400, "Nome do anúncio muito longo (máximo 400 caracteres)."),
  primaryText: z.string().trim().min(1, "Informe o texto principal.").max(5000, "Texto principal muito longo."),
  headline: z.string().trim().max(255, "Título muito longo (máximo 255 caracteres)."),
  description: z.string().trim().max(500, "Descrição muito longa (máximo 500 caracteres)."),
  url: httpUrl,
  cta: z.enum(AD_CTA_CODES, { error: "Selecione um botão de ação (CTA) válido." }),
  mediaId: z.uuid("Mídia inválida.").nullable().optional(),
  pageId: z.string().regex(/^\d{1,25}$/, "Página inválida.").nullable().optional(),
});

export type CorrigirAnuncioInput = z.input<typeof corrigirAnuncioSchema>;

export type RawCreative = {
  id?: string;
  url_tags?: string;
  object_story_spec?: {
    page_id?: string;
    instagram_user_id?: string;
    link_data?: {
      image_hash?: string;
      link?: string;
      message?: string;
      name?: string;
      description?: string;
      call_to_action?: { type?: string; value?: { link?: string } };
    };
    video_data?: {
      video_id?: string;
      image_url?: string;
      image_hash?: string;
      message?: string;
      title?: string;
      link_description?: string;
      call_to_action?: { type?: string; value?: { link?: string } };
    };
    template_data?: {
      link?: string;
      message?: string;
      name?: string;
      description?: string;
      call_to_action?: { type?: string };
    };
  };
  asset_feed_spec?: {
    bodies?: { text?: string }[];
    titles?: { text?: string }[];
    descriptions?: { text?: string }[];
    link_urls?: { website_url?: string }[];
    call_to_action_types?: string[];
    images?: { hash?: string }[];
    videos?: { video_id?: string; thumbnail_url?: string; thumbnail_hash?: string }[];
  };
};

export type AdCreativeDraft = {
  name: string;
  primaryText: string;
  headline: string;
  description: string;
  url: string;
  cta: AdCtaCode;
  originalImageHash?: string;
  originalVideoId?: string;
  originalPicture?: string;
  originalThumbnailHash?: string; // capa da biblioteca (#40): sem ela o criativo traz só a URL da miniatura
  pageId?: string;
  instagramId?: string;
  urlTags?: string;
};

const normalizeCta = (raw?: string): AdCtaCode =>
  raw && raw in AD_CTA_LABELS ? (raw as AdCtaCode) : "LEARN_MORE";

export const suggestedCorrectedName = (adName: string): string => {
  const base = adName.trim() || "Anúncio";
  if (base.endsWith(" (corrigido)")) return base.slice(0, 400);
  const suffix = " (corrigido)";
  return `${base.slice(0, 400 - suffix.length)}${suffix}`;
};

export function extractAdCopyFromCreative(adName: string, creative?: RawCreative | null): AdCreativeDraft {
  const oss = creative?.object_story_spec;
  const ld = oss?.link_data;
  const vd = oss?.video_data;
  const td = oss?.template_data;
  const afs = creative?.asset_feed_spec;

  const primaryText =
    ld?.message ?? vd?.message ?? td?.message ?? afs?.bodies?.[0]?.text ?? "";
  const headline =
    ld?.name ?? vd?.title ?? td?.name ?? afs?.titles?.[0]?.text ?? "";
  const description =
    ld?.description ?? vd?.link_description ?? td?.description ?? afs?.descriptions?.[0]?.text ?? "";
  const url =
    ld?.link ??
    ld?.call_to_action?.value?.link ??
    vd?.call_to_action?.value?.link ??
    td?.link ??
    afs?.link_urls?.[0]?.website_url ??
    "";
  const cta = normalizeCta(
    ld?.call_to_action?.type ??
      vd?.call_to_action?.type ??
      td?.call_to_action?.type ??
      afs?.call_to_action_types?.[0],
  );

  const originalImageHash = ld?.image_hash ?? afs?.images?.[0]?.hash ?? undefined;
  const originalVideoId = vd?.video_id ?? afs?.videos?.[0]?.video_id ?? undefined;
  const originalPicture = vd?.image_url ?? afs?.videos?.[0]?.thumbnail_url ?? undefined;
  const originalThumbnailHash = vd?.image_hash ?? afs?.videos?.[0]?.thumbnail_hash ?? undefined;

  return {
    name: suggestedCorrectedName(adName),
    primaryText,
    headline,
    description,
    url,
    cta,
    ...(originalImageHash ? { originalImageHash } : {}),
    ...(originalVideoId ? { originalVideoId } : {}),
    ...(originalPicture ? { originalPicture } : {}),
    ...(originalThumbnailHash ? { originalThumbnailHash } : {}),
    ...(oss?.page_id ? { pageId: oss.page_id } : {}),
    ...(oss?.instagram_user_id ? { instagramId: oss.instagram_user_id } : {}),
    ...(creative?.url_tags ? { urlTags: creative.url_tags } : {}),
  };
}

export type ResolvedMedia =
  | { kind: "image"; hash: string }
  | { kind: "video"; videoId: string; picture?: string; imageHash?: string };

export function buildCorrectedCreativeSpec(input: {
  pageId: string;
  instagramId?: string;
  urlTags?: string;
  primaryText: string;
  headline: string;
  description: string;
  url: string;
  cta: AdCtaCode;
  media: ResolvedMedia;
}) {
  const story = {
    page_id: input.pageId,
    ...(input.instagramId ? { instagram_user_id: input.instagramId } : {}),
  };
  const callToAction = { type: input.cta, value: { link: input.url } };
  const tags = input.urlTags ? { url_tags: input.urlTags } : {};

  if (input.media.kind === "image") {
    return {
      ...tags,
      object_story_spec: {
        ...story,
        link_data: {
          image_hash: input.media.hash,
          link: input.url,
          message: input.primaryText,
          ...(input.headline ? { name: input.headline } : {}),
          ...(input.description ? { description: input.description } : {}),
          call_to_action: callToAction,
        },
      },
    };
  }

  return {
    ...tags,
    object_story_spec: {
      ...story,
      video_data: {
        video_id: input.media.videoId,
        ...(input.media.imageHash ? { image_hash: input.media.imageHash } : input.media.picture ? { image_url: input.media.picture } : {}),
        message: input.primaryText,
        ...(input.headline ? { title: input.headline } : {}),
        ...(input.description ? { link_description: input.description } : {}),
        call_to_action: callToAction,
      },
    },
  };
}
