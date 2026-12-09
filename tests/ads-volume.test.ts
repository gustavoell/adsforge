import { describe, expect, it } from "vitest";
import { agregarVolume } from "@/lib/meta/ads-volume";

describe("ads_volume por página", () => {
  it("lê uso e limite de cada página; sem limite informado fica null", () => {
    const v = agregarVolume([[
      { actor_id: "111", ads_running_or_in_review_count: 12, limit_on_ads_running_or_in_review: 250 },
      { actor_id: "222", ads_running_or_in_review_count: 0 },
    ]]);
    expect(v.get("111")).toEqual({ running: 12, limit: 250 });
    expect(v.get("222")).toEqual({ running: 0, limit: null });
  });

  // a mesma página aparece em várias contas: nunca mostrar mais slots livres do que alguma conta permite
  it("na mesma página vista por várias contas, fica o par uso/limite da conta com menos slots livres", () => {
    const v = agregarVolume([
      [{ actor_id: "111", ads_running_or_in_review_count: 5, limit_on_ads_running_or_in_review: 50 }],
      [{ actor_id: "111", ads_running_or_in_review_count: 100, limit_on_ads_running_or_in_review: 250 }],
      [{ actor_id: "111", ads_running_or_in_review_count: 300 }],
    ]);
    expect(v.get("111")).toEqual({ running: 5, limit: 50 }); // 45 livres, não 50 - 300
  });

  it("limite definido pelo admin da página vale quando aperta mais, com a contagem do grupo de contas", () => {
    const linha = { actor_id: "111", ads_running_or_in_review_count: 10, limit_on_ads_running_or_in_review: 250, ad_limit_set_by_page_admin: 30 };
    expect(agregarVolume([[{ ...linha, ads_running_or_in_review_count_subject_to_limit_set_by_page: 25 }]]).get("111")).toEqual({ running: 25, limit: 30 });
    // sem limite do admin a contagem do grupo vem null e só vale o limite da Meta
    expect(agregarVolume([[{ ...linha, ad_limit_set_by_page_admin: null, ads_running_or_in_review_count_subject_to_limit_set_by_page: null }]]).get("111")).toEqual({ running: 10, limit: 250 });
  });

  it("sem limite informado em nenhuma conta, fica o maior uso visto", () => {
    const v = agregarVolume([[{ actor_id: "111", ads_running_or_in_review_count: 3 }], [{ actor_id: "111", ads_running_or_in_review_count: 8 }]]);
    expect(v.get("111")).toEqual({ running: 8, limit: null });
  });

  it("ignora linha sem page ID numérico ou com contagem inválida", () => {
    const v = agregarVolume([[
      { actor_id: "abc", ads_running_or_in_review_count: 1 },
      { actor_id: 333, ads_running_or_in_review_count: 1 },
      { actor_id: "444", ads_running_or_in_review_count: -1 },
      { actor_id: "555", ads_running_or_in_review_count: "3" },
      { actor_id: "666", ads_running_or_in_review_count: 2, limit_on_ads_running_or_in_review: 1.5 },
    ]]);
    expect([...v.keys()]).toEqual(["666"]);
    expect(v.get("666")).toEqual({ running: 2, limit: null });
  });
});
