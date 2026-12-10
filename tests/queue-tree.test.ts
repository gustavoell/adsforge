import { describe, expect, it } from "vitest";
import { buildTree, type TreeItem } from "@/app/(app)/fila/tree";

const it_ = (id: string, level: string, parentId: string | null, status = "done", accountId = "a1"): TreeItem =>
  ({ id, level, name: id, status, error: null, parentId, accountId, account: `Conta ${accountId}` });

describe("job tree in the queue", () => {
  it("groups by account and nests campaign > ad set > ad", () => {
    const r = buildTree([it_("c1", "campaign", null), it_("s1", "adset", "c1"), it_("ad1", "ad", "s1"), it_("ad2", "ad", "s1", "failed")]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ name: "Conta a1", level: "conta", status: "done" }); // as in the reference: a failure does not color the account
    expect(r[0].children.map((f) => f.id)).toEqual(["c1"]);
    expect(r[0].children[0].children[0].children.map((f) => f.id)).toEqual(["ad1", "ad2"]);
  });

  it("account pending while an item is queued or processing; a parent missing from the list becomes a root", () => {
    const r = buildTree([it_("c1", "campaign", null, "done", "a1"), it_("s9", "adset", "sumiu", "pending", "a2")]);
    expect(r.map((c) => c.status)).toEqual(["done", "pending"]);
    expect(r[1].children.map((f) => f.id)).toEqual(["s9"]);
    expect(buildTree([it_("c2", "campaign", null, "running")])[0].status).toBe("pending");
  });

  it("account with nothing created is not 'Concluído': failed if something failed, canceled if everything was canceled", () => {
    expect(buildTree([it_("c1", "campaign", null, "failed"), it_("s1", "adset", "c1", "failed")])[0].status).toBe("failed");
    expect(buildTree([it_("c1", "campaign", null, "canceled"), it_("s1", "adset", "c1", "canceled")])[0].status).toBe("canceled");
    expect(buildTree([it_("c1", "campaign", null, "failed"), it_("s1", "adset", "c1", "canceled")])[0].status).toBe("failed");
    expect(buildTree([it_("c1", "campaign", null, "done"), it_("s1", "adset", "c1", "canceled")])[0].status).toBe("done");
  });
});
