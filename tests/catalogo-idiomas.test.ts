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

import { lerIdiomas, salvarIdiomas } from "@/app/(app)/catalogo/actions";
import { idiomaVazio, mudancasIdiomas, validarIdiomas } from "@/app/(app)/catalogo/detalhe-logica";

const ctx = { connectionId: "00000000-0000-4000-8000-000000000001", catalogId: "555" };
const en = { codigo: "en_XX", titulo: "Chair", descricao: "A great chair", link: "https://x.com/en/chair", marca: "" };
const es = { codigo: "es_XX", titulo: "silla", descricao: "", link: "", marca: "" };

beforeEach(() => { st.graph.mockReset(); st.me.role = "dono"; });

describe("idiomas do produto: regras", () => {
  it("mudanças em relação ao lido da Meta", () => {
    expect(mudancasIdiomas([en, es], [en, es])).toEqual({ salvar: [], remover: [] });
    expect(mudancasIdiomas([{ ...en, titulo: "Seat" }, idiomaVazio("fr_XX")], [en, es])).toEqual({ salvar: [{ ...en, titulo: "Seat" }, idiomaVazio("fr_XX")], remover: ["es_XX"] });
  });
  it("valida campos e link", () => {
    expect(validarIdiomas([en, es])).toBeNull();
    expect(validarIdiomas([idiomaVazio("fr_XX")])).toBe("Preencha ao menos um campo em Francês");
    expect(validarIdiomas([{ ...es, link: "x.com" }])).toBe("Use links que começam com http:// ou https://");
  });
});

describe("idiomas do produto: Graph API", () => {
  it("lê override_details de idioma (values em objeto ou em lista name/value)", async () => {
    st.graph.mockResolvedValue({
      override_details: [
        { type: "country", key: "AE", values: { price: "55200 AED" } },
        { type: "language", key: "es_XX", values: { availability: "out of stock", name: "silla", description: "esta es una silla genial" } },
        { type: "language", key: "en_XX", values: [{ name: "title", value: "Chair" }, { name: "url", value: "https://x.com/en" }, { name: "brand", value: "B" }] },
      ],
    });
    const r = await lerIdiomas({ ...ctx, productId: "777" });
    expect(st.graph).toHaveBeenCalledWith("TOKEN", "777/override_details", { params: { type: "language" }, appSecret: undefined });
    expect(r).toEqual({ ok: true, items: [
      { codigo: "es_XX", titulo: "silla", descricao: "esta es una silla genial", link: "", marca: "" },
      { codigo: "en_XX", titulo: "Chair", descricao: "", link: "https://x.com/en", marca: "B" },
    ] });
  });

  it("grava pelo localized_items_batch: UPDATE só com campos preenchidos e DELETE só com o id", async () => {
    st.graph.mockResolvedValue({ handles: ["h1"], validation_status: [] });
    const r = await salvarIdiomas({ ...ctx, codigo: "SKU-1", salvar: [en, es], remover: ["fr_XX"] });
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

  it("erros da Meta em português", async () => {
    st.graph.mockResolvedValueOnce({ handles: [], validation_status: [{ retailer_id: "SKU-1", errors: [{ message: "Invalid link" }] }] });
    expect(await salvarIdiomas({ ...ctx, codigo: "SKU-1", salvar: [en], remover: [] })).toEqual({ ok: false, error: "O Facebook recusou a versão em outro idioma. Confira o link e os textos de cada idioma." });
    st.graph.mockResolvedValueOnce({ handles: [] });
    expect(await salvarIdiomas({ ...ctx, codigo: "SKU-1", salvar: [en], remover: [] })).toEqual({ ok: false, error: "O Facebook não aceitou as versões em outros idiomas. Tente de novo." });
    st.graph.mockRejectedValueOnce(new MetaError("Meta 100: (#100) Unrecognised field", 100, "invalid", "(#100) Unrecognised field", undefined, undefined, "(#100) Unrecognised field"));
    expect(await salvarIdiomas({ ...ctx, codigo: "SKU-1", salvar: [en], remover: [] })).toEqual({ ok: false, error: "O Facebook recusou os dados do idioma. Confira o código do produto e os campos." });
    st.graph.mockRejectedValueOnce(new MetaError("Meta 80014", 80014, "rate_limit", "Too many calls", undefined, undefined, "Too many calls"));
    expect((await lerIdiomas({ ...ctx, productId: "777" }) as { error: string }).error).toMatch(/pediu uma pausa/);
  });

  it("valida antes de chamar a Meta; só o dono grava", async () => {
    expect((await salvarIdiomas({ ...ctx, codigo: "SKU-1", salvar: [idiomaVazio("en_XX")], remover: [] })).ok).toBe(false);
    expect((await salvarIdiomas({ ...ctx, codigo: "SKU-1", salvar: [{ ...en, codigo: "inglês" }], remover: [] })).ok).toBe(false);
    st.me.role = "membro";
    expect(await salvarIdiomas({ ...ctx, codigo: "SKU-1", salvar: [en], remover: [] })).toEqual({ ok: false, error: "Só o dono pode mudar catálogos." });
    expect(st.graph).not.toHaveBeenCalled();
  });
});
