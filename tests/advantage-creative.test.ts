import { describe, expect, it, vi } from "vitest";
import { creativeSpec } from "../worker/process-item";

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
      enhance_cta: { enroll_status: "OPT_IN" },
    });
  });

  it("item antigo, sem creativeFeatures, segue sem o campo", () => {
    expect(recursos(undefined)).toBeUndefined();
  });
});
