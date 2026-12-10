import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

const st = vi.hoisted(() => ({ me: { userId: "U1", role: "dono", allowedAccountIds: new Set<string>() }, graph: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => st.me }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "c1", kind: "user", name: "P", fb_business_id: null, token_enc: "x", app_secret_enc: null, app_id: null } }) }) }) }) }),
}));
vi.mock("@/lib/crypto", () => ({ decrypt: () => "TOKEN" }));
vi.mock("@/lib/meta/client", async (orig) => ({ ...(await orig<typeof import("@/lib/meta/client")>()), graph: st.graph }));

import { readLanguagesAction, saveLanguagesAction } from "@/app/(app)/catalogo/actions";
import { emptyLanguage, languageChanges, validateLanguages } from "@/app/(app)/catalogo/detail-logic";

const ctx = { connectionId: "00000000-0000-4000-8000-000000000001", catalogId: "555" };
const en = { code: "en_XX", title: "Chair", description: "A great chair", link: "https://x.com/en/chair", brand: "" };
const es = { code: "es_XX", title: "silla", description: "", link: "", brand: "" };

beforeEach(() => { st.graph.mockReset(); st.me.role = "dono"; });

describe("product languages: rules", () => {
  it("changes relative to what was read from Meta", () => {
    expect(languageChanges([en, es], [en, es])).toEqual({ salvar: [], remover: [] });
    expect(languageChanges([{ ...en, title: "Seat" }, emptyLanguage("fr_XX")], [en, es])).toEqual({ salvar: [{ ...en, title: "Seat" }, emptyLanguage("fr_XX")], remover: ["es_XX"] });
  });
  it("validates fields and link", () => {
    expect(validateLanguages([en, es])).toBeNull();
    expect(validateLanguages([emptyLanguage("fr_XX")])).toBe("Preencha ao menos um campo em Francês");
    expect(validateLanguages([{ ...es, link: "x.com" }])).toBe("Use links que começam com http:// ou https://");
  });
});

describe("product languages: Graph API", () => {
  it("reads language override_details (values as an object or as a name/value list)", async () => {
    st.graph.mockResolvedValue({
      override_details: [
        { type: "country", key: "AE", values: { price: "55200 AED" } },
        { type: "language", key: "es_XX", values: { availability: "out of stock", name: "silla", description: "esta es una silla genial" } },
        { type: "language", key: "en_XX", values: [{ name: "title", value: "Chair" }, { name: "url", value: "https://x.com/en" }, { name: "brand", value: "B" }] },
      ],
    });
    const r = await readLanguagesAction({ ...ctx, productId: "777" });
    expect(st.graph).toHaveBeenCalledWith("TOKEN", "777/override_details", { params: { type: "language" }, appSecret: undefined });
    expect(r).toEqual({ ok: true, items: [
      { code: "es_XX", title: "silla", description: "esta es una silla genial", link: "", brand: "" },
      { code: "en_XX", title: "Chair", description: "", link: "https://x.com/en", brand: "B" },
    ] });
  });

  it("saves through localized_items_batch: UPDATE only with filled fields and DELETE only with the id", async () => {
    st.graph.mockResolvedValue({ handles: ["h1"], validation_status: [] });
    const r = await saveLanguagesAction({ ...ctx, codigo: "SKU-1", salvar: [en, es], remover: ["fr_XX"] });
    expect(r).toEqual({ ok: true });
    expect(st.graph).toHaveBeenCalledWith("TOKEN", "555/localized_items_batch", {
      method: "POST", appSecret: undefined,
      params: {
        item_type: "PRODUCT_ITEM",
        requests: [
          { method: "UPDATE", data: { id: "SKU-1", title: "Chair", description: "A great chair", link: "https://x.com/en/chair" }, localization: { type: "LANGUAGE", value: "en_XX" } },
          { method: "UPDATE", data: { id: "SKU-1", title: "silla" }, localization: { type: "LANGUAGE", value: "es_XX" } },
          { method: "DELETE", data: { id: "SKU-1" }, localization: { type: "LANGUAGE", value: "fr_XX" } },
        ],
      },
    });
  });

  it("Meta errors in Portuguese", async () => {
    st.graph.mockResolvedValueOnce({ handles: [], validation_status: [{ retailer_id: "SKU-1", errors: [{ message: "Invalid link" }] }] });
    expect(await saveLanguagesAction({ ...ctx, codigo: "SKU-1", salvar: [en], remover: [] })).toEqual({ ok: false, error: "O Facebook recusou a versão em outro idioma. Confira o link e os textos de cada idioma." });
    st.graph.mockResolvedValueOnce({ handles: [] });
    expect(await saveLanguagesAction({ ...ctx, codigo: "SKU-1", salvar: [en], remover: [] })).toEqual({ ok: false, error: "O Facebook não aceitou as versões em outros idiomas. Tente de novo." });
    st.graph.mockRejectedValueOnce(new MetaError("Meta 100: (#100) Unrecognised field", 100, "invalid", "(#100) Unrecognised field", undefined, undefined, "(#100) Unrecognised field"));
    expect(await saveLanguagesAction({ ...ctx, codigo: "SKU-1", salvar: [en], remover: [] })).toEqual({ ok: false, error: "O Facebook recusou os dados do idioma. Confira o código do produto e os campos." });
    st.graph.mockRejectedValueOnce(new MetaError("Meta 80014", 80014, "rate_limit", "Too many calls", undefined, undefined, "Too many calls"));
    expect((await readLanguagesAction({ ...ctx, productId: "777" }) as { error: string }).error).toMatch(/pediu uma pausa/);
  });

  it("validates before calling Meta; only the owner writes", async () => {
    expect((await saveLanguagesAction({ ...ctx, codigo: "SKU-1", salvar: [emptyLanguage("en_XX")], remover: [] })).ok).toBe(false);
    expect((await saveLanguagesAction({ ...ctx, codigo: "SKU-1", salvar: [{ ...en, code: "inglês" }], remover: [] })).ok).toBe(false);
    st.me.role = "membro";
    expect(await saveLanguagesAction({ ...ctx, codigo: "SKU-1", salvar: [en], remover: [] })).toEqual({ ok: false, error: "Só o dono pode mudar catálogos." });
    expect(st.graph).not.toHaveBeenCalled();
  });
});
