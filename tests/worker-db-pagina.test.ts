import { beforeEach, describe, expect, it, vi } from "vitest";

// PostgREST falso: bulk_items em memória, join com o status do lote e corte de 1000 linhas por resposta, como no Supabase
const banco = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], jobs: {} as Record<string, string> }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => {
      let patch: Record<string, unknown> | null = null;
      let de = 0, ate = Infinity;
      const filtros: ((r: Record<string, unknown>) => boolean)[] = [];
      const valor = (r: Record<string, unknown>, c: string) =>
        c === "bulk_jobs.status" ? banco.jobs[r.job_id as string] : c.startsWith("payload->>") ? (r.payload as Record<string, unknown>)[c.slice(10)] : r[c];
      const b = {
        update: (p: Record<string, unknown>) => { patch = p; return b; },
        select: () => b,
        eq: (c: string, v: unknown) => { filtros.push((r) => valor(r, c) === v); return b; },
        neq: (c: string, v: unknown) => { filtros.push((r) => valor(r, c) !== v); return b; },
        in: (c: string, v: unknown[]) => { filtros.push((r) => v.includes(valor(r, c))); return b; },
        order: () => b,
        range: (a: number, z: number) => { de = a; ate = z; return b; },
        then: (ok: (r: unknown) => void) => {
          const hit = banco.rows.filter((r) => filtros.every((f) => f(r))).sort((x, y) => String(x.id).localeCompare(String(y.id)));
          if (patch) hit.forEach((r) => Object.assign(r, patch));
          return ok({ data: hit.slice(de, Math.min(ate + 1, de + 1000)), error: null });
        },
      };
      return b;
    },
  }),
}));

async function carregar() {
  vi.resetModules();
  return (await import("../worker/db")).supabaseWorkerDb();
}
const linha = (id: string, level: string, status: string, parent_id: string | null, job_id = "J1") => ({ id, job_id, level, status, parent_id, ad_account_id: "A1", payload: {} });
const status = (id: string) => banco.rows.find((r) => r.id === id)!.status;

describe("failEmptyParents (#36)", () => {
  beforeEach(() => {
    banco.jobs = { J1: "running", JP: "publishing" };
    banco.rows = [
      linha("camp", "campaign", "pending", null),
      // s1 tem 1000 filhos vivos que enchem a 1ª página; s2 tem um só, que só aparece na 2ª página; s3 ficou sem filhos
      linha("s1", "adset", "pending", "camp"), linha("s2", "adset", "pending", "camp"), linha("s3", "adset", "pending", "camp"),
      ...Array.from({ length: 1000 }, (_, n) => linha(`a${String(n).padStart(4, "0")}`, "ad", "pending", "s1")),
      linha("b0000", "ad", "pending", "s2"),
      linha("z0", "ad", "failed", "s3"),
      // lote em gravação: o conjunto ainda pode receber filhos
      linha("sp", "adset", "pending", null, "JP"), linha("zp", "ad", "failed", "sp", "JP"),
    ];
  });

  it("lê os filhos vivos em páginas: pai com filho só na 2ª página não é falhado; o vazio é", async () => {
    const db = await carregar();
    const jobs = await db.failEmptyParents(["s1", "s2", "s3"], "vazio", "cascata");
    expect([status("s1"), status("s2"), status("s3")]).toEqual(["pending", "pending", "failed"]);
    expect(status("camp")).toBe("pending"); // a campanha ainda tem s1 e s2
    expect(jobs).toEqual(["J1"]);
  });

  it("sobe para a campanha quando todos os conjuntos dela ficaram vazios", async () => {
    banco.rows = banco.rows.filter((r) => !["s1", "s2"].includes(r.parent_id as string) && !["s1", "s2"].includes(r.id as string));
    const db = await carregar();
    await db.failEmptyParents(["s3"], "vazio", "cascata");
    expect([status("s3"), status("camp")]).toEqual(["failed", "failed"]);
  });

  it("não toca em pai de lote em gravação nem em pai fora da lista", async () => {
    const db = await carregar();
    await db.failEmptyParents(["sp"], "vazio", "cascata");
    expect(status("sp")).toBe("pending");
    expect(status("s3")).toBe("pending");
  });
});

describe("failPendingByPage (#36)", () => {
  it("falha só os anúncios pendentes da página na conta e devolve lotes e pais", async () => {
    banco.jobs = { J1: "running", J2: "running" };
    const ad = (id: string, pageId: string, extra: Record<string, unknown> = {}) => ({ ...linha(id, "ad", "pending", "s1"), payload: { pageId }, ...extra });
    banco.rows = [
      ad("certo1", "PG1"), ad("certo2", "PG1", { job_id: "J2", parent_id: "s2" }),
      ad("outraPagina", "PG2"), ad("outraConta", "PG1", { ad_account_id: "A2" }),
      ad("jaCriado", "PG1", { status: "done" }), ad("rodando", "PG1", { status: "running" }),
      { ...linha("conjunto", "adset", "pending", null), payload: { pageId: "PG1" } },
    ];
    const db = await carregar();
    const r = await db.failPendingByPage("A1", "PG1", "recusada", "permissao");
    expect(banco.rows.filter((x) => x.status === "failed").map((x) => x.id).sort()).toEqual(["certo1", "certo2"]);
    expect(r.jobs.sort()).toEqual(["J1", "J2"]);
    expect(r.parents.sort()).toEqual(["s1", "s2"]);
  });
});
