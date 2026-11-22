import { describe, expect, it, vi } from "vitest";
import { encrypt } from "@/lib/crypto";
import { MetaError } from "@/lib/meta/client";
import { accountStatusLabel, syncConnection } from "@/lib/meta/sync";
import type { Store } from "@/lib/meta/store";

const acct = (id: string, extra = {}) => ({ id, name: id, currency: "BRL", timezone_name: "America/Sao_Paulo", account_status: 1, amount_spent: "1500", balance: "20", ...extra });

function setup(lists: Record<string, unknown>, kind: "profile" | "system_user" = "profile") {
  const saved = { accounts: [] as { fb_account_id: string; status: string; amount_spent: number }[], pixels: [] as unknown[], pages: [] as unknown[], missing: [] as string[] };
  const db = {
    getConnection: vi.fn().mockResolvedValue({ id: "c1", kind, fb_business_id: "bm1", token_enc: encrypt("tok") }),
    patchConnection: vi.fn().mockResolvedValue(undefined),
    saveBusinesses: vi.fn().mockResolvedValue(undefined),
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
  const graph = vi.fn(async () => ({ id: "bm1", name: "BM" }));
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
      "me/accounts": [{ id: "p1", name: "Pag", tasks: ["ADVERTISE"], instagram_business_account: { id: "ig1", username: "iguser" }, picture: { data: { url: "u" } } }],
    });
    const r = await syncConnection("c1", deps);
    expect(r).toEqual({ accounts: 3, pages: 1, pixels: 1 });
    expect(saved.accounts.map((a) => a.fb_account_id).sort()).toEqual(["act_1", "act_2", "act_3"]);
    expect(saved.accounts[0]).toMatchObject({ status: "ativa", amount_spent: 1500 });
    expect(saved.pages[0]).toMatchObject({ ig_username: "iguser", can_advertise: true });
    expect(db.patchConnection).toHaveBeenLastCalledWith("c1", expect.objectContaining({ status: "ok", last_error: null }));
    expect([...saved.missing].sort()).toEqual(["act_1", "act_2", "act_3"]);
  });

  it("usuário do sistema lê tudo a partir da BM", async () => {
    const { deps, saved } = setup({ "bm1/owned_ad_accounts": [acct("act_9")], "bm1/owned_pages": [{ id: "p2", name: "P" }] }, "system_user");
    expect(await syncConnection("c1", deps)).toEqual({ accounts: 1, pages: 1, pixels: 0 });
    expect(saved.pages[0]).toMatchObject({ can_advertise: true });
  });

  it("erro auth marca a conexão como expired com mensagem legível", async () => {
    const { deps, db } = setup({ "me/businesses": new MetaError("x", 190, "auth", "Sessão expirada. Reconecte.") });
    await expect(syncConnection("c1", deps)).rejects.toBeInstanceOf(MetaError);
    expect(db.patchConnection).toHaveBeenCalledWith("c1", { status: "expired", last_error: "Sessão expirada. Reconecte." });
  });

  it("outro erro marca como error", async () => {
    const { deps, db } = setup({ "me/businesses": new MetaError("x", 1, "temporary", "Instável.") });
    await expect(syncConnection("c1", deps)).rejects.toThrow();
    expect(db.patchConnection).toHaveBeenCalledWith("c1", { status: "error", last_error: "Instável." });
  });
});

describe("accountStatusLabel", () => {
  it("mapeia códigos", () => {
    expect([1, 2, 7, 8, 9, 101, 3].map(accountStatusLabel)).toEqual(["ativa", "desativada", "pendente", "pendente", "pendente", "encerrada", "3"]);
  });
});
