import { describe, expect, it } from "vitest";
import { expand, type ExpandCtx } from "@/lib/bulk/expand";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";
import {
  appendProtectionTag,
  generateProtectionSnippet,
  isAllowedHost,
  normalizeDomain,
  normalizeRedirectUrl,
  parseAllowedDomains,
  protectionInputSchema,
  safeJsonForScript,
  tokenPrefix,
  urlMatchesAllowedDomains,
} from "@/lib/protecao";
import { creativeSpec } from "../worker/process-item";

const TOKEN = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const PROT_ID = "11111111-1111-4111-8111-111111111111";

const baseCtx: ExpandCtx = {
  accountNames: { a1: "Conta 1" },
  accountCurrencies: { a1: "BRL" },
  accountTimezones: { a1: "America/Sao_Paulo" },
  creativeNames: { c1: "Video 01" },
  now: new Date("2026-12-07T15:00:00Z"),
};

function baseConfig(patch: Partial<BulkConfig> = {}): BulkConfig {
  return bulkConfigSchema.parse({
    accounts: [{ adAccountId: "a1", pageId: "pg1", pixelId: "px1" }],
    objective: "OUTCOME_SALES",
    budget: { mode: "CBO", amount: 50, type: "daily" },
    bidStrategy: "LOWEST_COST_WITHOUT_CAP",
    creativeLevel: "AD",
    creatives: ["c1"],
    campaignCount: 1,
    campaignsPerCreative: 1,
    adSetsPerCampaign: 1,
    adsPerCreative: 1,
    texts: { primaryTexts: ["Texto"], headlines: ["Título"], descriptions: ["Desc"], url: "https://meusite.com.br/oferta", cta: "LEARN_MORE" },
    targeting: { geo_locations: { countries: ["BR"] } },
    naming: { campaign: "C1", adset: "S1", ad: "A1" },
    activateOnPublish: false,
    ...patch,
  });
}

describe("protecao: domínios e validação", () => {
  it("normaliza URLs/domínios, remove duplicatas e rejeita hosts inválidos ou internos", () => {
    expect(normalizeDomain("https://WWW.MeuSite.com.br:443/oferta?a=1")).toBe("www.meusite.com.br");
    expect(normalizeDomain("meusite.com.br.")).toBe("meusite.com.br");
    expect(normalizeDomain("localhost")).toBeNull();
    expect(normalizeDomain("app.local")).toBeNull();
    expect(normalizeDomain("127.0.0.1")).toBeNull();
    expect(normalizeDomain("*.meusite.com.br")).toBeNull();
    expect(normalizeDomain("sem-tld")).toBeNull();

    const parsed = parseAllowedDomains("https://Meusite.com.br/a\nmeusite.com.br, checkout.meusite.com.br\n127.0.0.1");
    expect(parsed.domains).toEqual(["meusite.com.br", "checkout.meusite.com.br"]);
    expect(parsed.invalid).toEqual(["127.0.0.1"]);
  });

  it("isAllowedHost e urlMatchesAllowedDomains aceitam exato/subdomínio e recusam sufixo falso", () => {
    expect(isAllowedHost("meusite.com.br", ["meusite.com.br"])).toBe(true);
    expect(isAllowedHost("promo.meusite.com.br", ["meusite.com.br"])).toBe(true);
    expect(isAllowedHost("fakemeusite.com.br", ["meusite.com.br"])).toBe(false);
    expect(urlMatchesAllowedDomains("https://promo.meusite.com.br/p", ["meusite.com.br"])).toBe(true);
    expect(urlMatchesAllowedDomains("https://fakemeusite.com.br/p", ["meusite.com.br"])).toBe(false);
    expect(urlMatchesAllowedDomains("javascript:alert(1)", ["meusite.com.br"])).toBe(false);
  });

  it("protectionInputSchema exige ao menos Anti-Clone ou Anti-Spy e normaliza redirectUrl", () => {
    const ok = protectionInputSchema.safeParse({
      name: "Oferta",
      allowedDomains: "meusite.com.br\nwww.meusite.com.br",
      redirectUrl: "meusite.com.br/oferta",
      antiClone: true,
      antiSpy: false,
      blockCopy: true,
      blockIframe: true,
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.allowedDomains).toEqual(["meusite.com.br", "www.meusite.com.br"]);
      expect(ok.data.redirectUrl).toBe("https://meusite.com.br/oferta");
    }

    const ambosOff = protectionInputSchema.safeParse({
      name: "Vazio",
      allowedDomains: "meusite.com.br",
      redirectUrl: "https://meusite.com.br",
      antiClone: false,
      antiSpy: false,
    });
    expect(ambosOff.success).toBe(false);

    // URL sem esquema cuja serialização final ultrapassa 2048 caracteres é rejeitada antes do banco
    expect(normalizeRedirectUrl(`meusite.com.br/${"a".repeat(2030)}`)).toBeNull();
  });
});

describe("protecao: urlTags e snippet seguro", () => {
  it("appendProtectionTag anexa af_p sem quebrar UTMs ou macros da Meta e evita duplicação", () => {
    const pfx = tokenPrefix(TOKEN);
    expect(pfx).toBe("a1b2c3d4");
    expect(appendProtectionTag(undefined, pfx)).toBe("af_p=a1b2c3d4");
    expect(appendProtectionTag("utm_source=FB&utm_campaign={{campaign.id}}", pfx)).toBe(
      "utm_source=FB&utm_campaign={{campaign.id}}&af_p=a1b2c3d4",
    );
    expect(appendProtectionTag("utm_source=FB&af_p=00000000&utm_medium=cpc", pfx)).toBe(
      "utm_source=FB&af_p=a1b2c3d4&utm_medium=cpc",
    );
    expect(appendProtectionTag("utm_source=FB", "invalido")).toBe("utm_source=FB");
  });

  it("generateProtectionSnippet escapa </script> e preserva explicitamente crawlers oficiais da Meta", () => {
    const snippet = generateProtectionSnippet({
      token: TOKEN,
      allowedDomains: ["meusite.com.br"],
      redirectUrl: "https://meusite.com.br/?x=</script><img&y=1",
      antiClone: true,
      antiSpy: true,
      blockCopy: true,
      blockIframe: true,
      endpointUrl: "https://adsforge.example.com/api/protecao/alerta",
    });

    // Não pode conter </script> fora do fechamento final
    expect(snippet.match(/<\/script>/gi)).toHaveLength(1);
    expect(safeJsonForScript("</script>&")).toBe("\"\\u003c/script\\u003e\\u0026\"");
    // Crawlers oficiais da Meta (Webmasters / Ads / Catalog) são explicitamente ignorados (sem cloaking)
    expect(snippet).toContain(
      "facebookexternalhit|facebookcatalog|facebot|meta-externalagent|meta-externalfetcher|meta-externalads|meta-webindexer",
    );
    expect(snippet).toContain("https://adsforge.example.com/api/protecao/alerta");
  });
});

describe("protecao: integração em expand() e creativeSpec()", () => {
  it("injeta af_p em urlTags quando antiSpy está ativo e envia apenas url_tags oficial à Meta", () => {
    const cfg = baseConfig({
      urlTags: "utm_source=FB&utm_campaign={{campaign.id}}",
      protection: { id: PROT_ID, tokenPrefix: "a1b2c3d4", antiClone: true, antiSpy: true },
    });
    const { items } = expand(cfg, baseCtx);
    const ad = items.find((i) => i.level === "ad")!;
    expect(ad.payload.urlTags).toBe("utm_source=FB&utm_campaign={{campaign.id}}&af_p=a1b2c3d4");

    const spec = creativeSpec(ad.payload as Parameters<typeof creativeSpec>[0], { hash: "img_hash_1" });
    expect(spec.url_tags).toBe("utm_source=FB&utm_campaign={{campaign.id}}&af_p=a1b2c3d4");
    expect(Object.keys(spec)).not.toContain("protection");
    expect(Object.keys(spec)).not.toContain("anti_spy");
  });

  it("cria urlTags com af_p mesmo quando o usuário deixou Parâmetros de URL vazios", () => {
    const cfg = baseConfig({
      urlTags: undefined,
      protection: { id: PROT_ID, tokenPrefix: "a1b2c3d4", antiClone: true, antiSpy: true },
    });
    const ad = expand(cfg, baseCtx).items.find((i) => i.level === "ad")!;
    expect(ad.payload.urlTags).toBe("af_p=a1b2c3d4");
  });

  it("não injeta af_p quando antiSpy está desligado ou quando o anúncio é Lead Form / App", () => {
    const soClone = baseConfig({
      urlTags: "utm_source=FB",
      protection: { id: PROT_ID, tokenPrefix: "a1b2c3d4", antiClone: true, antiSpy: false },
    });
    expect(expand(soClone, baseCtx).items.find((i) => i.level === "ad")!.payload.urlTags).toBe("utm_source=FB");

    const lead = baseConfig({
      objective: "OUTCOME_LEADS",
      leadForm: true,
      accounts: [{ adAccountId: "a1", pageId: "pg1", leadFormId: "123456" }],
      urlTags: undefined,
      protection: { id: PROT_ID, tokenPrefix: "a1b2c3d4", antiClone: true, antiSpy: true },
    });
    expect(expand(lead, baseCtx).items.find((i) => i.level === "ad")!.payload.urlTags).toBeUndefined();
  });
});
