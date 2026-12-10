import { describe, expect, it } from "vitest";
import { aggregateVolume } from "@/lib/meta/ads-volume";

describe("ads_volume per page", () => {
  it("reads usage and limit for each page; without a reported limit it stays null", () => {
    const v = aggregateVolume([[
      { actor_id: "111", ads_running_or_in_review_count: 12, limit_on_ads_running_or_in_review: 250 },
      { actor_id: "222", ads_running_or_in_review_count: 0 },
    ]]);
    expect(v.get("111")).toEqual({ running: 12, limit: 250 });
    expect(v.get("222")).toEqual({ running: 0, limit: null });
  });

  // the same page shows up in several accounts: never show more free slots than some account allows
  it("for the same page seen by several accounts, keeps the usage/limit pair of the account with fewest free slots", () => {
    const v = aggregateVolume([
      [{ actor_id: "111", ads_running_or_in_review_count: 5, limit_on_ads_running_or_in_review: 50 }],
      [{ actor_id: "111", ads_running_or_in_review_count: 100, limit_on_ads_running_or_in_review: 250 }],
      [{ actor_id: "111", ads_running_or_in_review_count: 300 }],
    ]);
    expect(v.get("111")).toEqual({ running: 5, limit: 50 }); // 45 free, not 50 - 300
  });

  it("the limit set by the page admin applies when it is tighter, with the account group count", () => {
    const row = { actor_id: "111", ads_running_or_in_review_count: 10, limit_on_ads_running_or_in_review: 250, ad_limit_set_by_page_admin: 30 };
    expect(aggregateVolume([[{ ...row, ads_running_or_in_review_count_subject_to_limit_set_by_page: 25 }]]).get("111")).toEqual({ running: 25, limit: 30 });
    // without an admin limit the group count comes as null and only the Meta limit applies
    expect(aggregateVolume([[{ ...row, ad_limit_set_by_page_admin: null, ads_running_or_in_review_count_subject_to_limit_set_by_page: null }]]).get("111")).toEqual({ running: 10, limit: 250 });
  });

  it("without a reported limit in any account, keeps the highest usage seen", () => {
    const v = aggregateVolume([[{ actor_id: "111", ads_running_or_in_review_count: 3 }], [{ actor_id: "111", ads_running_or_in_review_count: 8 }]]);
    expect(v.get("111")).toEqual({ running: 8, limit: null });
  });

  it("ignores rows without a numeric page ID or with an invalid count", () => {
    const v = aggregateVolume([[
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
