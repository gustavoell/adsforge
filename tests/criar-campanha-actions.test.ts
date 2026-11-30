import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import type { BulkConfig } from "@/lib/bulk/schema";

// banco falso (await no builder, como o Supabase): o `.in` filtra as linhas e fica registrado
const banco = vi.hoisted(() => ({ tabelas: {} as Record<string, Record<string, unknown>[]>, consultas: [] as { tabela: string; ids: unknown[] }[] }));
const meta = vi.hoisted(() => ({ graph: (() => {}) as (...a: unknown[]) => Promise<unknown> }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
// a prévia que passa do schema para aqui: o teste só olha a validação
vi.mock("@/lib/bulk/ctx", () => ({ loadCtx: async () => { throw new Error("passou do schema"); } }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "u", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/meta/account-token", () => ({ accountToken: async () => ({ token: "t", appSecret: undefined, fb: "act_1", currency: "BRL" }) }));
vi.mock("@/lib/meta/client", async (orig) => ({ ...(await orig<typeof import("@/lib/meta/client")>()), graph: (...a: unknown[]) => meta.graph(...a) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let linhas = banco.tabelas[tabela] ?? [];
      const b = {
        select: () => b,
        in: (col: string, ids: unknown[]) => { banco.consultas.push({ tabela, ids }); linhas = linhas.filter((l) => ids.includes(l[col])); return b; },
        eq: (col: string, v: unknown) => { linhas = linhas.filter((l) => l[col] === v); return b; },
        is: () => b,
        maybeSingle: async () => ({ data: linhas[0] ?? null, error: null }),
        then: (ok: (r: unknown) => void) => ok({ data: linhas, error: null }),
      };
      return b;
    },
  }),
}));

const { previewJob, publishJob, searchGeo, verificarTokens } = await import("@/app/(app)/criar-campanha/actions");

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
beforeEach(() => { banco.consultas.length = 0; });

describe("verificarTokens", () => {
  banco.tabelas = {
    ad_accounts: [{ id: A, connection_id: "c-valido" }, { id: B, connection_id: "c-antigo" }],
    connections: [{ id: "c-valido", name: "Perfil B", status: "active", token_expires_at: "2999-01-01T00:00:00Z" }, { id: "c-antigo", name: "Perfil Antigo", status: "expired", token_expires_at: null }],
  };
  it("só confere os perfis das contas escolhidas", async () => {
    expect(await verificarTokens([A])).toEqual({ ok: true });
    expect(banco.consultas).toEqual([{ tabela: "ad_accounts", ids: [A] }, { tabela: "connections", ids: ["c-valido"] }]);
    expect(await verificarTokens([A, B])).toEqual({ ok: false, error: "Perfil “Perfil Antigo” vencido; reconecte em Perfis Facebook." });
  });
  it("sem conta não consulta nada; id que não é uuid é recusado", async () => {
    expect(await verificarTokens([])).toEqual({ ok: true });
    expect(banco.consultas).toEqual([]);
    expect((await verificarTokens(["act_1"])).ok).toBe(false);
  });
});

describe("searchGeo", () => {
  it("se a Meta recusar 'neighborhood', refaz a busca sem bairros", async () => {
    const tipos: unknown[] = [];
    meta.graph = async (...a) => {
      const p = (a[2] as { params: { location_types: string[] } }).params.location_types;
      tipos.push(p);
      if (p.includes("neighborhood")) throw new MetaError("Meta 100: Invalid parameter", 100, "invalid", "x");
      return { data: [{ key: "BR", name: "Brasil", type: "country", country_code: "BR" }] };
    };
    expect(await searchGeo(A, "bra")).toEqual({ ok: true, results: [{ key: "country:BR", name: "Brasil", title: "Brasil", detail: "País", country: "BR" }] });
    expect(tipos).toEqual([["country", "region", "city", "neighborhood"], ["country", "region", "city"]]);
  });
  it("outros erros não refazem", async () => {
    let n = 0;
    meta.graph = async () => { n++; throw new MetaError("Meta 190: x", 190, "auth", "x"); };
    expect(await searchGeo(A, "bra")).toEqual({ ok: false, error: "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook." });
    expect(n).toBe(1);
  });
});

describe("previewJob e publishJob: o rascunho guarda o que a tela mostra", () => {
  const C = "00000000-0000-4000-8000-00000000000c", JOB = "00000000-0000-4000-8000-0000000000f1";
  const cfg = {
    accounts: [{ adAccountId: C, pageId: "p1" }], objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
    creativeLevel: "AD", creatives: ["a"], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
    texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
    targeting: { geo_locations: { countries: ["BR"] } }, naming: { campaign: "C", adset: "", ad: "" }, activateOnPublish: false,
  } satisfies BulkConfig;
  const existente = { id: "120000000001", name: "Black Friday", budgetMode: "ABO" as const };
  const limites = { adsetSpendMin: 40, adsetSpendMax: 30 };
  const passou = { ok: false, errors: ["passou do schema"] };
  const previa = (o: object) => previewJob({ ...cfg, ...o } as BulkConfig);

  it("campanha existente com o nome vazio passa (o expand usa o dela); sem ela o nome continua obrigatório", async () => {
    expect(await previa({ existingCampaign: existente, naming: { ...cfg.naming, campaign: "" } })).toEqual(passou);
    expect(await previa({ naming: { ...cfg.naming, campaign: "" } })).not.toEqual(passou);
  });
  it("limites com mínimo ≥ máximo: fora de CBO saem antes do schema; em CBO continuam recusados", async () => {
    const msg = { ok: false, errors: ["O mínimo precisa ser menor que o máximo."] };
    expect(await previa({ budget: { ...cfg.budget, mode: "ABO", ...limites } })).toEqual(passou);
    expect(await previa({ budget: { ...cfg.budget, ...limites }, existingCampaign: existente })).toEqual(passou); // quem manda é a existente (ABO)
    expect(await previa({ budget: { ...cfg.budget, ...limites } })).toEqual(msg);
    expect(await previa({ budget: { ...cfg.budget, mode: "ABO", ...limites }, existingCampaign: { ...existente, budgetMode: "CBO" } })).toEqual(msg);
  });
  it("publishJob relê o rascunho do banco e também passa do schema", async () => {
    banco.tabelas.bulk_jobs = [{ id: JOB, status: "draft", config: { ...cfg, existingCampaign: existente, naming: { ...cfg.naming, campaign: "" }, budget: { ...cfg.budget, mode: "ABO", ...limites } } }];
    // a trava seguinte ao schema é a conta, que não está no banco falso
    expect(await publishJob(JOB, { activateOnPublish: false })).toEqual({ ok: false, error: `${C}: Conta não encontrada.` });
  });
});
