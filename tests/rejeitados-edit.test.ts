import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/auth/permissions";
import {
  buildCorrectedCreativeSpec,
  corrigirAnuncioSchema,
  extractAdCopyFromCreative,
} from "@/lib/meta/rejeitados";

const st = vi.hoisted(() => ({
  me: { userId: "U1", role: "dono" as Role, allowedAccountIds: new Set<string>() },
  graph: vi.fn(),
  token: { token: "TOK", appSecret: "SEC", fb: "act_999", currency: "BRL", proxy: null } as
    | { token: string; appSecret: string | undefined; fb: string; currency: string | null; proxy: null }
    | string,
  tables: {
    ad_accounts: [] as Record<string, unknown>[],
    pages: [] as Record<string, unknown>[],
    media: [] as Record<string, unknown>[],
    media_uploads: [] as Record<string, unknown>[],
  },
  upserts: [] as Record<string, unknown>[],
  activities: [] as Record<string, unknown>[],
  revalidated: [] as string[],
  downloadBytes: Buffer.from("fake-image-bytes"),
  signedUrl: "https://storage.test/video.mp4?token=1",
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => void st.revalidated.push(p) }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => st.me }));
vi.mock("@/lib/activity", () => ({ logActivity: async (entry: Record<string, unknown>) => void st.activities.push(entry) }));
vi.mock("@/lib/meta/account-token", () => ({ accountToken: async () => st.token }));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graph: st.graph,
}));

function makeDb(tableData: typeof st.tables, trackUpsert = false) {
  return {
    from: (table: keyof typeof st.tables) => {
      let rows = [...(tableData[table] ?? [])];
      const chain = {
        select: () => chain,
        eq: (col: string, val: unknown) => {
          rows = rows.filter((r) => r[col] === val);
          return chain;
        },
        limit: (n: number) => {
          rows = rows.slice(0, n);
          return chain;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        upsert: async (row: Record<string, unknown>) => {
          if (trackUpsert) st.upserts.push(row);
          return { error: null };
        },
        then: (resolve: (v: unknown) => void) => resolve({ data: rows, error: null }),
      };
      return chain;
    },
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob([st.downloadBytes]), error: null }),
        createSignedUrl: async () => ({ data: { signedUrl: st.signedUrl }, error: null }),
      }),
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => makeDb(st.tables, false) }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => makeDb(st.tables, true) }));

const { anunciosRejeitados, corrigirERepublicarAnuncio } = await import("@/app/(app)/contas/ferramentas-actions");

const ACC_UUID = "00000000-0000-4000-8000-000000000001";
const MEDIA_IMG = "00000000-0000-4000-8000-000000000011";
const MEDIA_VID = "00000000-0000-4000-8000-000000000022";

beforeEach(() => {
  st.me = { userId: "U1", role: "dono", allowedAccountIds: new Set() };
  st.token = { token: "TOK", appSecret: "SEC", fb: "act_999", currency: "BRL", proxy: null };
  st.graph.mockReset();
  st.upserts.length = 0;
  st.activities.length = 0;
  st.revalidated.length = 0;
  st.tables.ad_accounts = [{ id: ACC_UUID, connection_id: "conn_1" }];
  st.tables.pages = [{ fb_page_id: "777888", connection_id: "conn_1" }];
  st.tables.media = [
    { id: MEDIA_IMG, kind: "image", storage_path: "m/img.jpg", status: "ready" },
    { id: MEDIA_VID, kind: "video", storage_path: "m/vid.mp4", status: "ready" },
  ];
  st.tables.media_uploads = [];
});

describe("rejeitados: extração e montagem pura de criativo", () => {
  it("extrai campos de link_data, video_data e asset_feed_spec", () => {
    const linkDraft = extractAdCopyFromCreative("Ad 1", {
      url_tags: "utm_source=fb",
      object_story_spec: {
        page_id: "111",
        instagram_user_id: "222",
        link_data: {
          image_hash: "h_abc",
          link: "https://site.com/p",
          message: "Texto original",
          name: "Título original",
          description: "Desc original",
          call_to_action: { type: "BUY_NOW" },
        },
      },
    });
    expect(linkDraft).toEqual({
      name: "Ad 1 (corrigido)",
      primaryText: "Texto original",
      headline: "Título original",
      description: "Desc original",
      url: "https://site.com/p",
      cta: "BUY_NOW",
      originalImageHash: "h_abc",
      pageId: "111",
      instagramId: "222",
      urlTags: "utm_source=fb",
    });

    const videoDraft = extractAdCopyFromCreative("Ad Vídeo", {
      object_story_spec: {
        page_id: "111",
        video_data: {
          video_id: "v_123",
          image_url: "https://thumb.test/p.jpg",
          message: "Texto vídeo",
          title: "Título vídeo",
          link_description: "Desc vídeo",
          call_to_action: { type: "NO_BUTTON", value: { link: "https://site.com/v" } },
        },
      },
    });
    expect(videoDraft).toMatchObject({
      primaryText: "Texto vídeo",
      headline: "Título vídeo",
      description: "Desc vídeo",
      url: "https://site.com/v",
      cta: "LEARN_MORE",
      originalVideoId: "v_123",
      originalPicture: "https://thumb.test/p.jpg",
    });

    const feedDraft = extractAdCopyFromCreative("Ad Multi", {
      asset_feed_spec: {
        bodies: [{ text: "Body 1" }],
        titles: [{ text: "Title 1" }],
        descriptions: [{ text: "Desc 1" }],
        link_urls: [{ website_url: "https://site.com/m" }],
        call_to_action_types: ["SHOP_NOW"],
        images: [{ hash: "h_feed" }],
      },
    });
    expect(feedDraft).toMatchObject({
      primaryText: "Body 1",
      headline: "Title 1",
      description: "Desc 1",
      url: "https://site.com/m",
      cta: "SHOP_NOW",
      originalImageHash: "h_feed",
    });
  });

  it("buildCorrectedCreativeSpec gera object_story_spec válido para imagem e vídeo", () => {
    expect(
      buildCorrectedCreativeSpec({
        pageId: "111",
        instagramId: "222",
        urlTags: "af_p=12345678",
        primaryText: "Novo texto",
        headline: "Novo título",
        description: "",
        url: "https://site.com/ok",
        cta: "LEARN_MORE",
        media: { kind: "image", hash: "h_1" },
      }),
    ).toEqual({
      url_tags: "af_p=12345678",
      object_story_spec: {
        page_id: "111",
        instagram_user_id: "222",
        link_data: {
          image_hash: "h_1",
          link: "https://site.com/ok",
          message: "Novo texto",
          name: "Novo título",
          call_to_action: { type: "LEARN_MORE", value: { link: "https://site.com/ok" } },
        },
      },
    });
  });

  // criativo de vídeo com capa da biblioteca (#40): só o hash, sem URL da miniatura
  it("capa do criativo original (video_data.image_hash ou thumbnail_hash) volta como image_hash no criativo corrigido", () => {
    const comCapa = extractAdCopyFromCreative("Ad Capa", {
      object_story_spec: { page_id: "111", video_data: { video_id: "v_1", image_hash: "h_capa", message: "T" } },
    });
    expect(comCapa).toMatchObject({ originalVideoId: "v_1", originalThumbnailHash: "h_capa" });
    expect(comCapa.originalPicture).toBeUndefined();
    expect(extractAdCopyFromCreative("Ad Multi", { asset_feed_spec: { videos: [{ video_id: "v_2", thumbnail_hash: "h_feed_capa" }] } }))
      .toMatchObject({ originalVideoId: "v_2", originalThumbnailHash: "h_feed_capa" });

    const spec = buildCorrectedCreativeSpec({
      pageId: "111", primaryText: "Novo", headline: "", description: "", url: "https://site.com/ok", cta: "LEARN_MORE",
      media: { kind: "video", videoId: "v_1", picture: "https://thumb.test/p.jpg", imageHash: "h_capa" },
    });
    expect(spec.object_story_spec).toEqual({
      page_id: "111",
      video_data: { video_id: "v_1", image_hash: "h_capa", message: "Novo", call_to_action: { type: "LEARN_MORE", value: { link: "https://site.com/ok" } } },
    });
  });

  it("corrigirAnuncioSchema normaliza URL sem esquema e recusa campos inválidos", () => {
    const ok = corrigirAnuncioSchema.safeParse({
      accountId: ACC_UUID,
      adId: "123456789",
      name: "Anúncio corrigido",
      primaryText: "Texto limpo",
      headline: "Título limpo",
      description: "",
      url: "meusite.com/oferta",
      cta: "LEARN_MORE",
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.url).toBe("https://meusite.com/oferta");

    expect(
      corrigirAnuncioSchema.safeParse({
        accountId: ACC_UUID,
        adId: "123456789",
        name: " ",
        primaryText: "Texto",
        headline: "Título",
        description: "",
        url: "ftp://invalido",
        cta: "LEARN_MORE",
      }).success,
    ).toBe(false);
  });
});

describe("server actions: anunciosRejeitados e corrigirERepublicarAnuncio", () => {
  it("anunciosRejeitados retorna draft pré-preenchido e adsetId", async () => {
    st.graph.mockResolvedValueOnce({
      data: [
        {
          id: "90001",
          name: "Anúncio Reprovado",
          effective_status: "DISAPPROVED",
          adset_id: "80001",
          campaign: { name: "Campanha X" },
          adset: { id: "80001", name: "Conjunto Y" },
          creative: {
            id: "70001",
            object_story_spec: {
              page_id: "777888",
              link_data: { image_hash: "h_orig", link: "https://loja.test", message: "Texto", name: "Título", call_to_action: { type: "SHOP_NOW" } },
            },
          },
          ad_review_feedback: { global: { "Texto impróprio": "Ajuste a cópia" } },
          updated_time: "2026-12-01T10:00:00Z",
        },
      ],
    });

    const res = await anunciosRejeitados(ACC_UUID);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ads[0]).toMatchObject({
        id: "90001",
        adsetId: "80001",
        motivos: ["Texto impróprio: Ajuste a cópia"],
        draft: {
          name: "Anúncio Reprovado (corrigido)",
          primaryText: "Texto",
          headline: "Título",
          url: "https://loja.test",
          cta: "SHOP_NOW",
          originalImageHash: "h_orig",
          pageId: "777888",
        },
      });
    }
  });

  it("bloqueia visualizador e gestor sem permissão na conta", async () => {
    st.me = { userId: "U2", role: "visualizador", allowedAccountIds: new Set([ACC_UUID]) };
    const rVis = await corrigirERepublicarAnuncio({
      accountId: ACC_UUID,
      adId: "90001",
      name: "Novo",
      primaryText: "Texto",
      headline: "Título",
      description: "",
      url: "https://loja.test",
      cta: "LEARN_MORE",
    });
    expect(rVis).toEqual({ ok: false, error: "Você não tem permissão para esta ação." });

    st.me = { userId: "U3", role: "gestor", allowedAccountIds: new Set() };
    const rGestor = await corrigirERepublicarAnuncio({
      accountId: ACC_UUID,
      adId: "90001",
      name: "Novo",
      primaryText: "Texto",
      headline: "Título",
      description: "",
      url: "https://loja.test",
      cta: "LEARN_MORE",
    });
    expect(rGestor).toEqual({ ok: false, error: "Sem permissão nesta conta." });
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("recusa anúncio que pertence a outra conta na Meta", async () => {
    st.graph.mockResolvedValueOnce({ account_id: "111", adset_id: "80001" });
    const res = await corrigirERepublicarAnuncio({
      accountId: ACC_UUID,
      adId: "90001",
      name: "Novo",
      primaryText: "Texto",
      headline: "Título",
      description: "",
      url: "https://loja.test",
      cta: "LEARN_MORE",
    });
    expect(res).toEqual({ ok: false, error: "Este anúncio não pertence à conta selecionada." });
  });

  it("cria novo criativo e novo anúncio PAUSED no mesmo adset mantendo mídia original", async () => {
    st.graph
      .mockResolvedValueOnce({
        account_id: "999",
        adset_id: "80001",
        creative: {
          id: "70001",
          url_tags: "utm_source=fb",
          object_story_spec: {
            page_id: "777888",
            link_data: { image_hash: "h_orig", link: "https://antigo.test", message: "Velho", name: "Velho", call_to_action: { type: "LEARN_MORE" } },
          },
        },
      })
      .mockResolvedValueOnce({ id: "cr_novo_1" })
      .mockResolvedValueOnce({ id: "ad_novo_1" });

    const res = await corrigirERepublicarAnuncio({
      accountId: ACC_UUID,
      adId: "90001",
      name: "Anúncio corrigido",
      primaryText: "Texto em conformidade",
      headline: "Título claro",
      description: "Descrição honesta",
      url: "https://loja.test/nova",
      cta: "SHOP_NOW",
    });

    expect(res).toEqual({ ok: true, adId: "ad_novo_1", creativeId: "cr_novo_1" });
    expect(st.graph).toHaveBeenNthCalledWith(
      2,
      "TOK",
      "act_999/adcreatives",
      expect.objectContaining({
        method: "POST",
        params: expect.objectContaining({
          name: "Anúncio corrigido",
          url_tags: "utm_source=fb",
          object_story_spec: {
            page_id: "777888",
            link_data: {
              image_hash: "h_orig",
              link: "https://loja.test/nova",
              message: "Texto em conformidade",
              name: "Título claro",
              description: "Descrição honesta",
              call_to_action: { type: "SHOP_NOW", value: { link: "https://loja.test/nova" } },
            },
          },
        }),
      }),
    );
    expect(st.graph).toHaveBeenNthCalledWith(
      3,
      "TOK",
      "act_999/ads",
      expect.objectContaining({
        method: "POST",
        params: {
          name: "Anúncio corrigido",
          adset_id: "80001",
          creative: { creative_id: "cr_novo_1" },
          status: "PAUSED",
        },
      }),
    );
    expect(st.revalidated).toEqual([`/contas/${ACC_UUID}/rejeitados`]);
    expect(st.activities[0]).toMatchObject({ action: "anuncio.corrigir_republicar", result: "ok", targetId: "ad_novo_1" });
  });

  it("sobe nova imagem da Biblioteca de Mídia quando escolhida e reutiliza em media_uploads", async () => {
    st.graph
      .mockResolvedValueOnce({
        account_id: "999",
        adset_id: "80001",
        creative: {
          id: "70001",
          object_story_spec: { page_id: "777888", link_data: { image_hash: "h_velho", link: "https://a.test", message: "x" } },
        },
      })
      .mockResolvedValueOnce({ images: { bytes: { hash: "h_nova_midia" } } })
      .mockResolvedValueOnce({ id: "cr_novo_2" })
      .mockResolvedValueOnce({ id: "ad_novo_2" });

    const res = await corrigirERepublicarAnuncio({
      accountId: ACC_UUID,
      adId: "90001",
      name: "Com nova imagem",
      primaryText: "Texto corrigido",
      headline: "Título",
      description: "",
      url: "https://loja.test",
      cta: "LEARN_MORE",
      mediaId: MEDIA_IMG,
    });

    expect(res).toEqual({ ok: true, adId: "ad_novo_2", creativeId: "cr_novo_2" });
    expect(st.upserts).toEqual([{ media_id: MEDIA_IMG, ad_account_id: ACC_UUID, fb_hash: "h_nova_midia", fb_video_id: null }]);
    expect(st.graph).toHaveBeenNthCalledWith(
      3,
      "TOK",
      "act_999/adcreatives",
      expect.objectContaining({
        params: expect.objectContaining({
          object_story_spec: expect.objectContaining({
            link_data: expect.objectContaining({ image_hash: "h_nova_midia" }),
          }),
        }),
      }),
    );
  });

  it("mantém a capa do vídeo original sem buscar a miniatura da Meta", async () => {
    st.graph
      .mockResolvedValueOnce({
        account_id: "999",
        adset_id: "80001",
        creative: { id: "70001", object_story_spec: { page_id: "777888", video_data: { video_id: "v_orig", image_hash: "h_capa", message: "x" } } },
      })
      .mockResolvedValueOnce({ id: "cr_capa" })
      .mockResolvedValueOnce({ id: "ad_capa" });

    const res = await corrigirERepublicarAnuncio({
      accountId: ACC_UUID, adId: "90001", name: "Vídeo com capa", primaryText: "Texto", headline: "", description: "", url: "https://loja.test", cta: "LEARN_MORE",
    });

    expect(res).toEqual({ ok: true, adId: "ad_capa", creativeId: "cr_capa" });
    expect(st.graph.mock.calls[1][1]).toBe("act_999/adcreatives");
    expect((st.graph.mock.calls[1][2] as { params: { object_story_spec: { video_data: unknown } } }).params.object_story_spec.video_data).toEqual({
      video_id: "v_orig", image_hash: "h_capa", message: "Texto", call_to_action: { type: "LEARN_MORE", value: { link: "https://loja.test" } },
    });
  });

  it("vídeo da biblioteca com capa sobe a imagem da capa e usa image_hash", async () => {
    st.tables.media[1].thumbnail_media_id = MEDIA_IMG;
    st.tables.media_uploads = [{ media_id: MEDIA_VID, ad_account_id: ACC_UUID, fb_hash: null, fb_video_id: "vid_meta_1" }];
    st.graph
      .mockResolvedValueOnce({ account_id: "999", adset_id: "80001", creative: { id: "70001", object_story_spec: { page_id: "777888" } } })
      .mockResolvedValueOnce({ status: { video_status: "ready" }, picture: "https://pic.test/p.jpg" })
      .mockResolvedValueOnce({ images: { bytes: { hash: "h_capa_nova" } } })
      .mockResolvedValueOnce({ id: "cr_novo_3" })
      .mockResolvedValueOnce({ id: "ad_novo_3" });

    const res = await corrigirERepublicarAnuncio({
      accountId: ACC_UUID, adId: "90001", name: "Novo vídeo", primaryText: "Texto", headline: "", description: "", url: "https://loja.test", cta: "LEARN_MORE", mediaId: MEDIA_VID,
    });

    expect(res).toEqual({ ok: true, adId: "ad_novo_3", creativeId: "cr_novo_3" });
    expect(st.graph.mock.calls[2][1]).toBe("act_999/adimages");
    expect(st.upserts).toEqual([{ media_id: MEDIA_IMG, ad_account_id: ACC_UUID, fb_hash: "h_capa_nova", fb_video_id: null }]);
    expect((st.graph.mock.calls[3][2] as { params: { object_story_spec: { video_data: unknown } } }).params.object_story_spec.video_data).toEqual({
      video_id: "vid_meta_1", image_hash: "h_capa_nova", message: "Texto", call_to_action: { type: "LEARN_MORE", value: { link: "https://loja.test" } },
    });
  });

  it("retorna erro amigável se vídeo da biblioteca ainda estiver processando na Meta", async () => {
    st.graph
      .mockResolvedValueOnce({
        account_id: "999",
        adset_id: "80001",
        creative: { id: "70001", object_story_spec: { page_id: "777888" } },
      })
      .mockResolvedValueOnce({ id: "vid_meta_1" })
      .mockResolvedValueOnce({ status: { video_status: "processing" } });

    const res = await corrigirERepublicarAnuncio({
      accountId: ACC_UUID,
      adId: "90001",
      name: "Com novo vídeo",
      primaryText: "Texto corrigido",
      headline: "Título",
      description: "",
      url: "https://loja.test",
      cta: "LEARN_MORE",
      mediaId: MEDIA_VID,
    });

    expect(res).toEqual({
      ok: false,
      error: "O vídeo ainda está processando na Meta. Aguarde alguns segundos e clique em Corrigir e republicar novamente.",
    });
    expect(st.upserts).toEqual([{ media_id: MEDIA_VID, ad_account_id: ACC_UUID, fb_hash: null, fb_video_id: "vid_meta_1" }]);
  });
});
