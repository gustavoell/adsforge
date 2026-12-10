import { describe, expect, it, vi } from "vitest";
import { catalogSpec, creativeSpec } from "../worker/process-item";

vi.mock("server-only", () => ({}));

const base = { creativeId: "M1", pageId: "111", url: "https://loja.test", texts: { primaryTexts: ["a"], headlines: ["h"], descriptions: [], cta: "LEARN_MORE" } };
const features = (creativeFeatures?: Record<string, boolean>) =>
  (creativeSpec({ ...base, creativeFeatures }, { hash: "abc" }) as { degrees_of_freedom_spec?: { creative_features_spec: Record<string, { enroll_status: string }> } }).degrees_of_freedom_spec?.creative_features_spec;

describe("Advantage+ Creative in the creative", () => {
  it("Enhance CTA is sent as enhance_cta only when enabled (the key is not in the v27.0 reference)", () => {
    expect(features({ enhanceCta: true })?.enhance_cta).toEqual({ enroll_status: "OPT_IN" });
    expect(features({})?.enhance_cta).toBeUndefined();
  });

  it("full payload: only documented keys, no Product Tags nor Video Effects", () => {
    expect(features({ enhanceCta: true, relevantComments: true, productTags: true, videoEffects: true })).toEqual({
      creative_stickers: { enroll_status: "OPT_OUT" }, text_optimizations: { enroll_status: "OPT_OUT" }, image_touchups: { enroll_status: "OPT_OUT" },
      description_automation: { enroll_status: "OPT_OUT" }, site_extensions: { enroll_status: "OPT_OUT" }, inline_comment: { enroll_status: "OPT_IN" },
      enhance_cta: { enroll_status: "OPT_IN" }, product_extensions: { enroll_status: "OPT_OUT" },
    });
  });

  it("old item, without creativeFeatures, only carries the product_extensions opt-out", () => {
    expect(features(undefined)).toEqual({ product_extensions: { enroll_status: "OPT_OUT" } });
  });

  // v27.0: without the field Meta may enable showing catalog products next to the media
  it("product_extensions is sent as OPT_OUT even with other features enabled", () => {
    expect(features({})?.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
    expect(features({ relevantComments: true, siteExtensions: true })?.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
  });

  it("catalog and lead form also carry the product_extensions opt-out", () => {
    type Spec = { degrees_of_freedom_spec: { creative_features_spec: Record<string, unknown> } };
    const catalog = catalogSpec({ ...base, catalog: { productSetId: "PS1" } }) as Spec;
    expect(catalog.degrees_of_freedom_spec.creative_features_spec.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
    const form = creativeSpec({ ...base, leadFormId: "LF1" }, { video_id: "V1", picture: "https://x.test/p.jpg" }) as Spec;
    expect(form.degrees_of_freedom_spec.creative_features_spec.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
  });
});
