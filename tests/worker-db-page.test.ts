import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake PostgREST: in-memory bulk_items, join with the job status and a 1000-row cap per response, as in Supabase
const fakeDb = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], jobs: {} as Record<string, string> }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => {
      let patch: Record<string, unknown> | null = null;
      let start = 0, end = Infinity;
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      const fieldValue = (r: Record<string, unknown>, c: string) =>
        c === "bulk_jobs.status" ? fakeDb.jobs[r.job_id as string] : c.startsWith("payload->>") ? (r.payload as Record<string, unknown>)[c.slice(10)] : r[c];
      const b = {
        update: (p: Record<string, unknown>) => { patch = p; return b; },
        select: () => b,
        eq: (c: string, v: unknown) => { filters.push((r) => fieldValue(r, c) === v); return b; },
        neq: (c: string, v: unknown) => { filters.push((r) => fieldValue(r, c) !== v); return b; },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(fieldValue(r, c))); return b; },
        order: () => b,
        range: (a: number, z: number) => { start = a; end = z; return b; },
        then: (ok: (r: unknown) => void) => {
          const hit = fakeDb.rows.filter((r) => filters.every((f) => f(r))).sort((x, y) => String(x.id).localeCompare(String(y.id)));
          if (patch) hit.forEach((r) => Object.assign(r, patch));
          return ok({ data: hit.slice(start, Math.min(end + 1, start + 1000)), error: null });
        },
      };
      return b;
    },
  }),
}));

async function load() {
  vi.resetModules();
  return (await import("../worker/db")).supabaseWorkerDb();
}
const row = (id: string, level: string, status: string, parent_id: string | null, job_id = "J1") => ({ id, job_id, level, status, parent_id, ad_account_id: "A1", payload: {} });
const status = (id: string) => fakeDb.rows.find((r) => r.id === id)!.status;

describe("failEmptyParents (#36)", () => {
  beforeEach(() => {
    fakeDb.jobs = { J1: "running", JP: "publishing" };
    fakeDb.rows = [
      row("camp", "campaign", "pending", null),
      // s1 has 1000 live children filling the 1st page; s2 has only one, which shows up only on the 2nd page; s3 has no children left
      row("s1", "adset", "pending", "camp"), row("s2", "adset", "pending", "camp"), row("s3", "adset", "pending", "camp"),
      ...Array.from({ length: 1000 }, (_, n) => row(`a${String(n).padStart(4, "0")}`, "ad", "pending", "s1")),
      row("b0000", "ad", "pending", "s2"),
      row("z0", "ad", "failed", "s3"),
      // job still being written: the ad set may still receive children
      row("sp", "adset", "pending", null, "JP"), row("zp", "ad", "failed", "sp", "JP"),
    ];
  });

  it("reads live children in pages: a parent whose child is only on the 2nd page is not failed; the empty one is", async () => {
    const db = await load();
    const jobs = await db.failEmptyParents(["s1", "s2", "s3"], "vazio", "cascata");
    expect([status("s1"), status("s2"), status("s3")]).toEqual(["pending", "pending", "failed"]);
    expect(status("camp")).toBe("pending"); // the campaign still has s1 and s2
    expect(jobs).toEqual(["J1"]);
  });

  it("cascades up to the campaign when all of its ad sets are empty", async () => {
    fakeDb.rows = fakeDb.rows.filter((r) => !["s1", "s2"].includes(r.parent_id as string) && !["s1", "s2"].includes(r.id as string));
    const db = await load();
    await db.failEmptyParents(["s3"], "vazio", "cascata");
    expect([status("s3"), status("camp")]).toEqual(["failed", "failed"]);
  });

  it("does not touch a parent of a job being written nor a parent outside the list", async () => {
    const db = await load();
    await db.failEmptyParents(["sp"], "vazio", "cascata");
    expect(status("sp")).toBe("pending");
    expect(status("s3")).toBe("pending");
  });
});

describe("failPendingByPage (#36)", () => {
  it("fails only the page's pending ads in the account and returns jobs and parents", async () => {
    fakeDb.jobs = { J1: "running", J2: "running" };
    const ad = (id: string, pageId: string, extra: Record<string, unknown> = {}) => ({ ...row(id, "ad", "pending", "s1"), payload: { pageId }, ...extra });
    fakeDb.rows = [
      ad("certo1", "PG1"), ad("certo2", "PG1", { job_id: "J2", parent_id: "s2" }),
      ad("outraPagina", "PG2"), ad("outraConta", "PG1", { ad_account_id: "A2" }),
      ad("jaCriado", "PG1", { status: "done" }), ad("rodando", "PG1", { status: "running" }),
      { ...row("conjunto", "adset", "pending", null), payload: { pageId: "PG1" } },
    ];
    const db = await load();
    const r = await db.failPendingByPage("A1", "PG1", "recusada", "permissao");
    expect(fakeDb.rows.filter((x) => x.status === "failed").map((x) => x.id).sort()).toEqual(["certo1", "certo2"]);
    expect(r.jobs.sort()).toEqual(["J1", "J2"]);
    expect(r.parents.sort()).toEqual(["s1", "s2"]);
  });
});
