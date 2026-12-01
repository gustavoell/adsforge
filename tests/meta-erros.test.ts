import { describe, expect, it } from "vitest";
import { MetaError } from "@/lib/meta/client";
import { faltando, mensagemMeta } from "@/lib/meta/erros";

const meta = (kind: MetaError["kind"], raw: string) => new MetaError("x", 1, kind, raw, undefined, undefined, raw);

describe("mensagemMeta", () => {
  it("traduz o texto cru da Meta por tipo", () => {
    expect(mensagemMeta(meta("auth", "Invalid OAuth access token"))).toMatch(/^Token expirado/);
    expect(mensagemMeta(meta("rate_limit", "User request limit reached"))).toMatch(/pausa/);
    expect(mensagemMeta(meta("invalid", "Invalid appsecret_proof provided in the API argument"))).toMatch(/outro app/);
  });
  it("mantém a mensagem nossa (sem texto da Meta) e usa o padrão fora da Meta", () => {
    expect(mensagemMeta(new MetaError("x", 0, "permission", "Faltam permissões no token: ads_read."))).toBe("Faltam permissões no token: ads_read.");
    expect(mensagemMeta(new Error("boom"), "padrão")).toBe("padrão");
  });
});

describe("faltando", () => {
  it("lista as permissões obrigatórias que não vieram", () => {
    expect(faltando(["ads_read", "ads_management", "business_management", "pages_show_list"])).toEqual(["catalog_management", "pages_read_engagement"]);
  });
});
