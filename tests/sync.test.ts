import { describe, expect, it, vi } from "vitest";
import { encrypt } from "@/lib/crypto";
import { MetaError } from "@/lib/meta/client";
import { accountStatusLabel, AVISO_PARCIAL, mapLimit, syncConnection } from "@/lib/meta/sync";
import type { Store } from "@/lib/meta/store";

const acct = (id: string, extra = {}) => ({ id, name: id, currency: "BRL", timezone_name: "America/Sao_Paulo", account_status: 1, amount_spent: "1500", balance: "20", ...extra });

function setup(lists: Record<string, unknown>, kind: "profile" | "system_user" = "profile") {
  const saved = { accounts: [] as { fb_account_id: string; status: string; amount_spent: number }[], pixels: [] as unknown[], pages: [] as unknown[], missing: [] as string[], prune: [] as unknown[], businesses: [] as unknown[] };
  const db = {
    getConnection: vi.fn().mockResolvedValue({ id: "c1", kind, fb_business_id: "bm1", token_enc: encrypt("tok") }),
    patchConnection: vi.fn().mockResolvedValue(undefined),
    saveBusinesses: vi.fn(async (_c: string, rows: unknown[]) => void saved.businesses.push(...rows)),
    prune: vi.fn(async (_c: string, keep: unknown) => void saved.prune.push(keep)),
    saveAccounts: vi.fn(async (_c: string, rows: never[]) => void saved.accounts.push(...rows)),
    markMissing: vi.fn(async (_c: string, keep: string[]) => void saved.missing.push(...keep)),
    savePages: vi.fn(async (_c: string, rows: unknown[]) => void saved.pages.push(...rows)),
    savePixels: vi.fn(async (rows: unknown[]) => void saved.pixels.push(...rows)),
  } as unknown as Store;
  const graphPaged = vi.fn(async (_t: string, path: string) => {
    const v = lists[path];
    if (v instanceof Error) throw v;
    return (v as unknown[]) ?? [];
  });
  // leitura em lote (?ids=): caminho "" com params.ids; pixels em "?ids", gasto em "?today"/"?yesterday" e BMs em "?bm"; o resto devolve a BM
  const graph = vi.fn(async (_t: string, path: string, o: { params?: Record<string, string> } = {}) => {
    if (path !== "") return { id: "bm1", name: "BM" };
    const f = o.params!.fields;
    const chave = f.startsWith("adspixels") ? "?ids" : f === "created_time" ? "?bm" : f.includes("(today)") ? "?today" : "?yesterday";
    const v = lists[chave];
    if (v instanceof Error) throw v;
    const out: Record<string, unknown> = {};
    for (const id of o.params!.ids.split(",")) {
      if (chave === "?ids") {
        const px = (lists[`${id}/adspixels`] as unknown[]) ?? [];
        out[id] = { adspixels: lists[`${id}/adspixels#mais`] ? { data: px.slice(0, 1), paging: { next: "https://graph.facebook.com/x" } } : { data: px } };
      }
      else if (chave === "?bm") out[id] = { created_time: (v as Record<string, string> | undefined)?.[id] };
      else { const spend = (v as Record<string, string> | undefined)?.[id]; out[id] = spend === undefined ? { id } : { insights: { data: [{ spend }] } }; }
    }
    return out;
  });
  return { db, saved, deps: { db, graph: graph as never, graphPaged: graphPaged as never } };
}

describe("syncConnection", () => {
  it("perfil com 2 BMs e 1 conta pessoal grava 3 contas sem duplicar", async () => {
    const { deps, saved, db } = setup({
      "me/businesses": [{ id: "b1", name: "B1" }, { id: "b2", name: "B2" }],
      "me/adaccounts": [acct("act_3"), acct("act_1")],
      "b1/owned_ad_accounts": [acct("act_1")],
      "b2/client_ad_accounts": [acct("act_2")],
      "act_1/adspixels": [{ id: "px1", name: "Pixel" }],
      "me/accounts": [{ id: "p1", name: "Pag", category: "Shopping & Retail", tasks: ["ADVERTISE"], instagram_business_account: { id: "ig1", username: "iguser" }, picture: { data: { url: "u" } } }],
    });
    const r = await syncConnection("c1", deps);
    expect(r).toEqual({ accounts: 3, pages: 1, pixels: 1, incompleto: false });
    expect(saved.accounts.map((a) => a.fb_account_id).sort()).toEqual(["act_1", "act_2", "act_3"]);
    expect(saved.accounts[0]).toMatchObject({ status: "ativa", amount_spent: 1500 });
    expect(saved.pages[0]).toMatchObject({ ig_username: "iguser", can_advertise: true, category: "Shopping & Retail" });
    expect(db.patchConnection).toHaveBeenLastCalledWith("c1", expect.objectContaining({ status: "ok", last_error: null }));
    expect([...saved.missing].sort()).toEqual(["act_1", "act_2", "act_3"]);
  });

  it("usuário do sistema lê só o que foi liberado a ele; a BM vem de cada conta", async () => {
    const { deps, saved } = setup({ "me/adaccounts": [acct("act_9", { business: { id: "b7", name: "BM Sete" } })], "me/accounts": [{ id: "p2", name: "P" }], "bm1/owned_ad_accounts": [acct("act_x")] }, "system_user");
    expect(await syncConnection("c1", deps)).toEqual({ accounts: 1, pages: 1, pixels: 0, incompleto: false });
    expect(saved.pages[0]).toMatchObject({ can_advertise: true, category: null });
    expect(saved.businesses).toEqual([{ fb_business_id: "b7", name: "BM Sete" }, { fb_business_id: "bm1", name: "BM" }]);
  });

  it("lista recusada pela Meta: não marca contas como sumidas, não apaga nada e avisa", async () => {
    const { deps, db, saved } = setup({
      "me/businesses": [{ id: "b1", name: "B1" }],
      "me/adaccounts": [acct("act_3")],
      "b1/owned_ad_accounts": new MetaError("x", 200, "permission", "sem"),
    });
    const r = await syncConnection("c1", deps);
    expect(r.incompleto).toBe(true);
    expect(db.markMissing).not.toHaveBeenCalled();
    expect(saved.prune).toEqual([]);
    expect(db.patchConnection).toHaveBeenLastCalledWith("c1", expect.objectContaining({ status: "ok", last_error: AVISO_PARCIAL }));
  });

  it.each(["me/accounts", "me/adaccounts", "me/businesses", "b1/client_ad_accounts"])("lista %s cortada no teto de páginas: não marca sumidas nem apaga", async (cortada) => {
    const lists: Record<string, unknown> = { "me/businesses": [{ id: "b1", name: "B1" }], "me/adaccounts": [acct("act_1")], "me/accounts": [{ id: "p1" }] };
    lists[cortada] = Object.assign([...((lists[cortada] as unknown[]) ?? [])], { incompleto: true });
    const { deps, db, saved } = setup(lists);
    const r = await syncConnection("c1", deps);
    expect(r.incompleto).toBe(true);
    expect(db.markMissing).not.toHaveBeenCalled();
    expect(saved.prune).toEqual([]);
    expect(saved.accounts.map((a) => a.fb_account_id)).toEqual(["act_1"]);
  });

  it("conta com mais pixels que o lote traz (paging.next) é lida inteira à parte", async () => {
    const { deps, saved } = setup({ "me/adaccounts": [acct("act_1")], "act_1/adspixels": [{ id: "px1" }, { id: "px2" }], "act_1/adspixels#mais": true });
    expect((await syncConnection("c1", deps)).incompleto).toBe(false);
    expect(saved.prune).toEqual([expect.objectContaining({ pixels: ["px1", "px2"] })]);
  });

  it("leitura completa apaga o que não voltou (páginas, BMs, pixels)", async () => {
    const { deps, saved } = setup({ "me/businesses": [{ id: "b1", name: "B1" }], "me/adaccounts": [acct("act_1")], "act_1/adspixels": [{ id: "px1" }], "me/accounts": [{ id: "p1" }] });
    await syncConnection("c1", deps);
    expect(saved.prune).toEqual([{ pages: ["p1"], businesses: ["b1"], accounts: ["act_1"], pixels: ["px1"] }]);
  });

  it("lote de pixels recusado cai para uma leitura por conta", async () => {
    const { deps, saved } = setup({ "me/adaccounts": [acct("act_1")], "?ids": new MetaError("x", 100, "invalid", "x"), "act_1/adspixels": [{ id: "px9", name: "N" }] });
    await syncConnection("c1", deps);
    expect(saved.pixels).toEqual([{ fb_account_id: "act_1", fb_pixel_id: "px9", name: "N" }]);
  });

  it("gasto de hoje/ontem em unidades menores; conta sem insights = 0; e a criação da BM", async () => {
    const { deps, saved } = setup({
      "me/adaccounts": [acct("act_1", { business: { id: "b1", name: "B1" } }), acct("act_2", { currency: "JPY" })],
      "?today": { act_1: "12.34", act_2: "500" }, "?yesterday": { act_1: "1" }, "?bm": { b1: "2026-11-28T10:00:00+0000" },
    }, "system_user");
    await syncConnection("c1", deps);
    const [a1, a2] = saved.accounts as unknown as Record<string, unknown>[];
    expect(a1).toMatchObject({ spend_today: 1234, spend_yesterday: 100, fb_business_id: "b1", bm_created_at: "2026-11-28T10:00:00+0000" });
    expect(a1.spend_read_at).toEqual(expect.any(String));
    expect(a2).toMatchObject({ spend_today: 500, spend_yesterday: 0, fb_business_id: null, bm_created_at: null });
  });

  it("lote de gasto ou de BM recusado fica null e não derruba a sincronização", async () => {
    const { deps, saved } = setup({
      "me/adaccounts": [acct("act_1", { business: { id: "b1" } })],
      "?today": new MetaError("x", 200, "permission", "sem"), "?yesterday": new MetaError("x", 100, "invalid", "x"), "?bm": new MetaError("x", 200, "permission", "sem"),
    }, "system_user");
    expect((await syncConnection("c1", deps)).incompleto).toBe(false);
    expect(saved.accounts[0]).toMatchObject({ spend_today: null, spend_yesterday: null, spend_read_at: null, fb_business_id: "b1", bm_created_at: null });
  });

  it("erro auth marca a conexão como expired com mensagem em português", async () => {
    const { deps, db } = setup({ "me/adaccounts": new MetaError("x", 190, "auth", "Invalid OAuth access token", undefined, undefined, "Invalid OAuth access token - Cannot parse access token") });
    await expect(syncConnection("c1", deps)).rejects.toBeInstanceOf(MetaError);
    expect(db.patchConnection).toHaveBeenCalledWith("c1", { status: "expired", last_error: expect.stringMatching(/^Token expirado ou inválido/) });
  });

  it("outro erro marca como error", async () => {
    const { deps, db } = setup({ "me/adaccounts": new MetaError("x", 1, "temporary", "Instável.", undefined, undefined, "Service temporarily unavailable") });
    await expect(syncConnection("c1", deps)).rejects.toThrow();
    expect(db.patchConnection).toHaveBeenCalledWith("c1", { status: "error", last_error: "O Facebook não respondeu agora. Tente de novo em alguns minutos." });
  });
});

describe("mapLimit", () => {
  const adiado = () => { let ok!: () => void; const p = new Promise<void>((r) => { ok = r; }); return { p, ok }; };

  it("nunca passa do limite, chega nele e devolve na ordem da entrada", async () => {
    let ativos = 0, pico = 0;
    const r = await mapLimit([5, 1, 4, 2, 3, 0, 6], 3, async (ms) => {
      pico = Math.max(pico, ++ativos);
      await new Promise((ok) => setTimeout(ok, ms));
      ativos--;
      return ms * 10;
    });
    expect(pico).toBe(3);
    expect(r).toEqual([50, 10, 40, 20, 30, 0, 60]);
  });

  it("no primeiro erro não inicia novas, espera as em andamento e rejeita com ele", async () => {
    const lento = adiado();
    const iniciados: number[] = [];
    let lentoTerminou = false;
    const p = mapLimit([0, 1, 2, 3], 2, async (i) => {
      iniciados.push(i);
      if (i === 0) { await lento.p; lentoTerminou = true; return i; }
      throw new Error(`falhou ${i}`);
    });
    let resolvido = false;
    p.catch(() => {}).finally(() => { resolvido = true; });
    await new Promise((ok) => setTimeout(ok, 5));
    expect(resolvido).toBe(false); // ainda espera o item 0
    lento.ok();
    await expect(p).rejects.toThrow("falhou 1");
    expect(lentoTerminou).toBe(true);
    expect(iniciados).toEqual([0, 1]);
  });

  it("lista vazia", async () => expect(await mapLimit([], 4, async () => 1)).toEqual([]));
});

describe("accountStatusLabel", () => {
  it("mapeia códigos", () => {
    expect([1, 2, 3, 7, 8, 9, 100, 101, 42].map(accountStatusLabel)).toEqual(["ativa", "desativada", "pendente", "em análise de risco", "aguardando liquidação", "em carência", "pendente fechamento", "encerrada", "42"]);
  });
});
