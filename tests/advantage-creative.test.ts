import { describe, expect, it, vi } from "vitest";
import { catalogSpec, creativeSpec } from "../worker/process-item";

vi.mock("server-only", () => ({}));

const base = { creativeId: "M1", pageId: "111", url: "https://loja.test", texts: { primaryTexts: ["a"], headlines: ["h"], descriptions: [], cta: "LEARN_MORE" } };
const recursos = (creativeFeatures?: Record<string, boolean>) =>
  (creativeSpec({ ...base, creativeFeatures }, { hash: "abc" }) as { degrees_of_freedom_spec?: { creative_features_spec: Record<string, { enroll_status: string }> } }).degrees_of_freedom_spec?.creative_features_spec;

describe("Advantage+ Creative no criativo", () => {
  it("Melhorar CTA vai como enhance_cta só quando ligado (a chave não está na referência v27.0)", () => {
    expect(recursos({ enhanceCta: true })?.enhance_cta).toEqual({ enroll_status: "OPT_IN" });
    expect(recursos({})?.enhance_cta).toBeUndefined();
  });

  it("payload completo: só chaves documentadas, nada de Tags de Produto nem Efeitos de Vídeo", () => {
    expect(recursos({ enhanceCta: true, relevantComments: true, productTags: true, videoEffects: true })).toEqual({
      creative_stickers: { enroll_status: "OPT_OUT" }, text_optimizations: { enroll_status: "OPT_OUT" }, image_touchups: { enroll_status: "OPT_OUT" },
      description_automation: { enroll_status: "OPT_OUT" }, site_extensions: { enroll_status: "OPT_OUT" }, inline_comment: { enroll_status: "OPT_IN" },
      enhance_cta: { enroll_status: "OPT_IN" }, product_extensions: { enroll_status: "OPT_OUT" },
    });
  });

  it("item antigo, sem creativeFeatures, só leva o opt-out de product_extensions", () => {
    expect(recursos(undefined)).toEqual({ product_extensions: { enroll_status: "OPT_OUT" } });
  });

  // v27.0: sem o campo a Meta pode ativar a apresentação de produtos do catálogo ao lado da mídia
  it("product_extensions vai OPT_OUT mesmo com outros recursos ligados", () => {
    expect(recursos({})?.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
    expect(recursos({ relevantComments: true, siteExtensions: true })?.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
  });

  it("catálogo e formulário também levam o opt-out de product_extensions", () => {
    type Spec = { degrees_of_freedom_spec: { creative_features_spec: Record<string, unknown> } };
    const catalogo = catalogSpec({ ...base, catalog: { productSetId: "PS1" } }) as Spec;
    expect(catalogo.degrees_of_freedom_spec.creative_features_spec.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
    const form = creativeSpec({ ...base, leadFormId: "LF1" }, { video_id: "V1", picture: "https://x.test/p.jpg" }) as Spec;
    expect(form.degrees_of_freedom_spec.creative_features_spec.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
  });
});
