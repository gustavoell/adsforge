import { describe, expect, it } from "vitest";
import { type BulkConfig } from "@/lib/bulk/schema";
import { expand } from "@/lib/bulk/expand";

const base: BulkConfig = {
  accounts: [{ adAccountId: "act_1", pageId: "p1", pixelId: "px1" }],
  objective: "OUTCOME_TRAFFIC",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD",
  creatives: ["a", "b", "c", "d"],
  campaignCount: 1,
  campaignsPerCreative: 1,
  adSetsPerCampaign: 1,
  adsPerCreative: 1,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } },
  naming: { campaign: "C{campanha_n}", adset: "S{conjunto_n}", ad: "{criativo} A{anuncio_n}" },
  activateOnPublish: false,
};
const ctx = {
  accountNames: { act_1: "Loja 1", act_2: "Loja 2" },
  accountCurrencies: { act_1: "BRL", act_2: "BRL" },
  accountTimezones: { act_1: "America/Sao_Paulo", act_2: "America/Sao_Paulo" },
  creativeNames: { a: "va", b: "vb", c: "vc", d: "vd" },
  now: new Date("2026-11-22T12:00:00Z"),
};
type Conta = BulkConfig["accounts"][number];
const ads = (conta: Partial<Conta>, o: Partial<BulkConfig> = {}) =>
  expand({ ...base, ...o, accounts: [{ ...base.accounts[0], ...conta }] }, ctx).items.filter((i) => i.level === "ad");
const perfis = (conta: Partial<Conta>, o?: Partial<BulkConfig>) => ads(conta, o).map((i) => i.payload.instagramId);

describe("expand: perfis do Instagram em rodízio por anúncio", () => {
  it("2 perfis e 4 anúncios saem A, B, A, B", () => {
    expect(perfis({ instagramIds: ["A", "B"] })).toEqual(["A", "B", "A", "B"]);
  });

  it("o rodízio segue o índice do anúncio na conta, atravessando conjuntos como o pool de páginas", () => {
    expect(perfis({ instagramIds: ["A", "B", "C"] }, { creatives: ["a", "b"], adSetsPerCampaign: 2 })).toEqual(["A", "B", "C", "A"]);
  });

  it("config antiga só com instagramId gera o mesmo payload de antes: o mesmo perfil em todos e nada mais muda", () => {
    const antigos = ads({ instagramId: "IG1" });
    expect(antigos.map((i) => i.payload.instagramId)).toEqual(["IG1", "IG1", "IG1", "IG1"]);
    expect(antigos.every((i) => !("instagramIds" in i.payload))).toBe(true);
    const semPerfil = ads({});
    const semInstagram = antigos.map((i) => {
      const payload = { ...i.payload };
      delete payload.instagramId;
      return { ...i, payload };
    });
    expect(semInstagram).toEqual(semPerfil);
    expect(ads({ instagramIds: ["IG1"] })).toEqual(antigos);
  });

  it("sem perfil (ou lista vazia) o anúncio vai sem instagramId e a Meta usa o Instagram da página", () => {
    expect(ads({}).every((i) => !("instagramId" in i.payload))).toBe(true);
    expect(ads({ instagramIds: [] }).every((i) => !("instagramId" in i.payload))).toBe(true);
  });

  it("instagramIds tem prioridade sobre o instagramId antigo quando os dois existem", () => {
    expect(perfis({ instagramId: "IG1", instagramIds: ["A", "B"] })).toEqual(["A", "B", "A", "B"]);
  });
});
