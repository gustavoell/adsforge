import { describe, expect, it } from "vitest";
import { matchesEligible, matchesStatus, DEFAULT_COLUMNS, PAGE_COLUMNS, readSort, slotsSortValue, nextSort, saveSort, pageSlots, STATUS_OPTIONS } from "@/app/(app)/paginas/logic";
import { loadVisible, saveVisible, sortRows } from "@/lib/table";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("Pages: status filter", () => {
  it("no filter passes everything; no-permission and blacklist filter correctly; the rest doesn't match (no data)", () => {
    expect(matchesStatus("", true)).toBe(true);
    expect(matchesStatus("sem_permissao", false)).toBe(true);
    expect(matchesStatus("sem_permissao", true)).toBe(false);
    expect(matchesStatus("blacklist", true, true)).toBe(true);
    expect(matchesStatus("blacklist", true, false)).toBe(false);
    expect(matchesStatus("suspensa", false)).toBe(false);
  });
});

describe("Pages: Status options and the eligible-in-account filter", () => {
  it("Blacklist comes right after Suspended and is enabled (not unavailable)", () => {
    const v = STATUS_OPTIONS.map((o) => o.value);
    expect(v.slice(0, 5)).toEqual(["ok", "alguns", "risco", "suspensa", "blacklist"]);
    expect(STATUS_OPTIONS.filter((o) => o.unavailable)).toEqual([]);
  });

  it("without an account passes everything; with an account, only the eligible fb ids", () => {
    expect(matchesEligible(null, "123")).toBe(true);
    const s = new Set(["111"]);
    expect(matchesEligible(s, "111")).toBe(true);
    expect(matchesEligible(s, "222")).toBe(false);
    expect(matchesEligible(new Set(), "111")).toBe(false);
  });
});

describe("Pages: sorting", () => {
  it("cycles ascending, descending, neutral and restarts on another column", () => {
    const a = nextSort(null, "pagina");
    expect(a).toEqual({ col: "pagina", dir: "asc" });
    const b = nextSort(a, "pagina");
    expect(b).toEqual({ col: "pagina", dir: "desc" });
    expect(nextSort(b, "pagina")).toBeNull();
    expect(nextSort(b, "status")).toEqual({ col: "status", dir: "asc" });
  });

  it("saves and reads; discards a removed column and a bad value", () => {
    const s = mem();
    saveSort(s, "paginas", { col: "status", dir: "desc" });
    expect(readSort(s, "paginas", ["pagina", "status"])).toEqual({ col: "status", dir: "desc" });
    expect(readSort(s, "paginas", ["pagina"])).toBeNull();
    s.setItem("adsforge:ordem:paginas", "{ruim");
    expect(readSort(s, "paginas", ["status"])).toBeNull();
    expect(readSort(null, "paginas", ["status"])).toBeNull();
  });
});

describe("Pages: columns", () => {
  it("doesn't expose a pools column and discards an old preference saved in the browser", () => {
    const current = [...PAGE_COLUMNS];
    const defaults = [...DEFAULT_COLUMNS];
    expect(current).not.toContain("pools");
    expect(defaults).not.toContain("ig");

    const s = mem();
    saveVisible(s, "paginas", ["pagina", "status", "pools"], [...current, "pools"]);
    expect(loadVisible(s, "paginas", current, defaults)).toEqual(["pagina", "status"]);
    saveSort(s, "paginas", { col: "pools", dir: "asc" });
    expect(readSort(s, "paginas", current)).toBeNull();
  });
});

describe("Pages: Available Slots", () => {
  const syncedAt = "2026-12-09T13:00:00.000Z";

  it("the column shows by default right after Page", () => {
    expect(PAGE_COLUMNS.slice(0, 2)).toEqual(["pagina", "slots"]);
    expect(DEFAULT_COLUMNS).toContain("slots");
  });

  it("free = limit - in use; never negative when the page is over the limit", () => {
    expect(pageSlots({ ads_limit: 250, ads_running: 40, ads_volume_synced_at: syncedAt })).toEqual({ used: 40, limit: 250, free: 210, syncedAt });
    expect(pageSlots({ ads_limit: 100, ads_running: 130, ads_volume_synced_at: syncedAt })?.free).toBe(0);
  });

  it("without a limit from Meta doesn't invent free slots; never synced shows no number", () => {
    expect(pageSlots({ ads_limit: null, ads_running: 7, ads_volume_synced_at: syncedAt })).toEqual({ used: 7, limit: null, free: null, syncedAt });
    expect(pageSlots({ ads_limit: 250, ads_running: 3, ads_volume_synced_at: null })).toBeNull();
    expect(pageSlots(undefined)).toBeNull(); // database without 0028
  });

  it("sorts by free slots: no reported limit after any number, never synced always last", () => {
    const page = (name: string, ads_limit: number | null, ads_running: number | null) => ({ name, slots: pageSlots({ ads_limit, ads_running, ads_volume_synced_at: ads_running === null ? null : syncedAt }) });
    const rows = [page("nunca", 250, null), page("sem-limite", null, 4), page("cheia", 10, 10), page("folgada", 250, 3)];
    const order = (dir: "asc" | "desc") => sortRows(rows, (r) => slotsSortValue(r.slots), dir).map((r) => r.name);
    expect(order("asc")).toEqual(["cheia", "folgada", "sem-limite", "nunca"]);
    expect(order("desc")).toEqual(["sem-limite", "folgada", "cheia", "nunca"]);
  });
});
