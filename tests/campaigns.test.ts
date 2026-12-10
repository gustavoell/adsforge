import { describe, expect, it } from "vitest";
import { actionValue, ACTION_TYPES, bucketOf, viewCounts, DEFAULT_FILTERS, filterRows, readMemory, loadViews, roasAndValue, statusLabel, saveMemory, saveView, ALL_BUCKETS, type CampaignRow } from "@/lib/campaigns";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const L = (id: string, o: Partial<CampaignRow> = {}): CampaignRow => ({ id, name: `Camp ${id}`, status: "ACTIVE", effective: "ACTIVE", spend: 0, impressions: 0, ...o });
const rows = [
  L("1", { spend: 10, impressions: 500 }),
  L("2"), // active without impressions
  L("3", { status: "PAUSED", effective: "PAUSED", spend: 5, impressions: 40 }),
  L("4", { effective: "DISAPPROVED", accountName: "Loja Sul" }),
];

describe("views", () => {
  it("counts each view from the rows", () => {
    expect(viewCounts(rows)).toEqual({ todas: 4, gastando: 2, sem_entrega: 1, reprovados: 1 });
  });
  it("filters by view, status, rejected and search (name, id or account)", () => {
    const f = { ...DEFAULT_FILTERS };
    expect(filterRows(rows, { ...f, visao: "sem_entrega" }).map((r) => r.id)).toEqual(["2"]);
    expect(filterRows(rows, { ...f, status: ["off"] }).map((r) => r.id)).toEqual(["3"]);
    expect(filterRows(rows, { ...f, status: ["active"] }).map((r) => r.id)).toEqual(["1", "2"]);
    expect(filterRows(rows, { ...f, status: ["notDelivering"] }).map((r) => r.id)).toEqual(["4"]);
    expect(filterRows(rows, { ...f, status: [] })).toEqual([]);
    expect(filterRows(rows, { ...f, q: "loja sul" }).map((r) => r.id)).toEqual(["4"]);
    expect(filterRows(rows, { ...f, reprovados: true }).map((r) => r.id)).toEqual(["4"]);
    expect(filterRows(rows, { ...f, q: " camp 3" }).map((r) => r.id)).toEqual(["3"]);
  });
});

describe("saved views", () => {
  it("saves, rereads and replaces by the same name", () => {
    const s = mem();
    saveView(s, "Minhas", { ...DEFAULT_FILTERS, status: ["active"], contas: ["a"] });
    saveView(s, "Minhas", { ...DEFAULT_FILTERS, q: "x" });
    const l = loadViews(s);
    expect(l).toHaveLength(1);
    expect(l[0].filtros.q).toBe("x");
  });
  it("empty name does not save; bad JSON or invalid item becomes an empty list", () => {
    const s = mem();
    expect(saveView(s, "  ", DEFAULT_FILTERS)).toEqual([]);
    s.setItem("adsforge:visoes-campanhas", "{");
    expect(loadViews(s)).toEqual([]);
    s.setItem("adsforge:visoes-campanhas", JSON.stringify([{ name: "x", filtros: { status: "?" } }]));
    expect(loadViews(s)).toEqual([]);
    expect(loadViews(null)).toEqual([]);
  });
});

import { bidLabel } from "@/lib/campaigns";
describe("bidLabel", () => {
  it("translates the strategy; empty stays empty", () => {
    expect(bidLabel("COST_CAP")).toBe("Meta de custo por resultado");
    expect(bidLabel(undefined)).toBe("");
    expect(bidLabel("XYZ")).toBe("Outra");
  });
});

describe("delivery status (reference buckets)", () => {
  it("groups effective_status like the reference", () => {
    expect(bucketOf("ACTIVE")).toBe("active");
    expect(bucketOf("PAUSED")).toBe("off");
    expect(bucketOf("ADSET_PAUSED")).toBe("inactive");
    expect(bucketOf("PENDING_REVIEW")).toBe("pending");
    expect(bucketOf("DISAPPROVED")).toBe("notDelivering");
    expect(bucketOf("ARCHIVED")).toBe("completed");
    expect(bucketOf("DELETED")).toBe("deleted");
    expect(bucketOf("XYZ")).toBe("off");
  });
  it("trigger text", () => {
    expect(statusLabel(ALL_BUCKETS)).toBe("Todos os Status");
    expect(statusLabel([])).toBe("Nenhum status");
    expect(statusLabel(["pending"])).toBe("Pendente");
    expect(statusLabel(["pending", "off"])).toBe("2 status");
  });
  it("saved view in the old format is converted", () => {
    const s = mem();
    s.setItem("adsforge:visoes-campanhas", JSON.stringify([{ name: "v", filtros: { ...DEFAULT_FILTERS, status: "pausadas" } }]));
    expect(loadViews(s)[0].filtros.status).toEqual(["off"]);
  });
});

describe("metrics", () => {
  const a = [{ action_type: "offsite_conversion.fb_pixel_purchase", value: "3" }, { action_type: "omni_purchase", value: "4" }];
  it("first action_type in the list wins; missing becomes 0", () => {
    expect(actionValue(a, ACTION_TYPES.purchase)).toBe(4);
    expect(actionValue(a, ACTION_TYPES.lead)).toBe(0);
    expect(actionValue(undefined, ACTION_TYPES.lead)).toBe(0);
  });
  it("Meta ROAS or value / spend", () => {
    expect(roasAndValue(10, [{ action_type: "omni_purchase", value: "2.5" }], undefined)).toEqual({ roas: 2.5, value: 25 });
    expect(roasAndValue(10, undefined, [{ action_type: "purchase", value: "30" }])).toEqual({ roas: 3, value: 30 });
    expect(roasAndValue(0, undefined, undefined)).toEqual({ roas: 0, value: 0 });
  });
});

describe("screen memory", () => {
  it("saves and rereads only valid values", () => {
    const s = mem();
    saveMemory(s, { contas: ["a"], periodo: "30d", aba: "adset", status: ["active"] });
    expect(readMemory(s)).toEqual({ contas: ["a"], periodo: "30d", aba: "adset", status: ["active"] });
    s.setItem("adsforge:campanhas", JSON.stringify({ contas: [1], periodo: "x", aba: "y", status: ["?"] }));
    expect(readMemory(s)).toEqual({});
    s.setItem("adsforge:campanhas", "{");
    expect(readMemory(s)).toEqual({});
  });
});
