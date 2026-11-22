import { describe, expect, it } from "vitest";
import { runPublish, type PublishStore } from "@/lib/bulk/publish";
import type { ItemRow } from "@/lib/bulk/plan";

const row = (id: string, level: ItemRow["level"]): ItemRow => ({ id, job_id: "j", ad_account_id: "a", level, parent_id: null, seq: 0, name: id, payload: {} });
const rows = { campaign: [row("c1", "campaign")], adset: [row("s1", "adset")], ad: [row("a1", "ad")] };

function fake(over: Partial<PublishStore> = {}) {
  const log: string[] = [];
  const store: PublishStore = {
    lock: async () => (log.push("lock"), true),
    insert: async (r) => (log.push(`insert:${r.map((x) => x.id)}`), null),
    deleteItems: async (ids) => (log.push(`delete:${ids}`), true),
    finish: async (_j, t) => (log.push(`finish:${t}`), true),
    revert: async () => void log.push("revert"),
    ...over,
  };
  return { store, log };
}

describe("runPublish", () => {
  it("caminho feliz: trava, insere por nível, enfileira", async () => {
    const { store, log } = fake();
    expect(await runPublish(store, "j", rows, 3)).toEqual({ ok: true });
    expect(log).toEqual(["lock", "insert:c1", "insert:s1", "insert:a1", "finish:3"]);
  });
  it("trava perdida: nada é inserido nem apagado", async () => {
    const { store, log } = fake({ lock: async () => false });
    const r = await runPublish(store, "j", rows, 3);
    expect(r).toMatchObject({ ok: false, error: "Este lote já está sendo publicado." });
    expect(log).toEqual([]);
  });
  it("falha na inserção: apaga só os ids próprios e volta a rascunho", async () => {
    const { store, log } = fake({ insert: async (r) => (r[0].id === "s1" ? "boom" : null) });
    const r = await runPublish(store, "j", rows, 3);
    expect(r.ok).toBe(false);
    expect(log).toEqual(["lock", "delete:c1,s1,a1", "revert"]);
  });
  it("falha ao enfileirar: desfaz", async () => {
    const { store, log } = fake({ finish: async () => false });
    expect((await runPublish(store, "j", rows, 3)).ok).toBe(false);
    expect(log.slice(-2)).toEqual(["delete:c1,s1,a1", "revert"]);
  });
  it("apagar falhou: não volta a rascunho e avisa", async () => {
    const { store, log } = fake({ insert: async (r) => (r[0].id === "s1" ? "boom" : null), deleteItems: async () => false });
    const r = await runPublish(store, "j", rows, 3);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("Voltar a rascunho") });
    expect(log).not.toContain("revert");
  });
});
