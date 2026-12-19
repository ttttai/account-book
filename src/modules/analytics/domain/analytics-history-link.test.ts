import { describe, expect, it } from "vitest";

import { createAnalyticsCategoryHistoryUrl } from "./analytics-history-link";

const GROUP_ID = "10000000-0000-4000-8000-000000000001";
const CATEGORY_ID = "30000000-0000-4000-8000-000000000001";
const MEMBER_ID = "40000000-0000-4000-8000-00000000000a";

describe("createAnalyticsCategoryHistoryUrl", () => {
  it("グループ対象は月・支出・カテゴリだけで絞り込み、memberを付けない (AC-ANA-019-1)", () => {
    expect(
      createAnalyticsCategoryHistoryUrl({
        groupId: GROUP_ID,
        month: "2026-09",
        categoryId: CATEGORY_ID,
      }),
    ).toBe(
      `/groups/${GROUP_ID}/history?month=2026-09&type=expense&category=${CATEGORY_ID}`,
    );
  });

  it("自分・指定メンバー対象は支出した人の絞り込みを加える (AC-ANA-019-1)", () => {
    expect(
      createAnalyticsCategoryHistoryUrl({
        groupId: GROUP_ID,
        month: "2026-09",
        categoryId: CATEGORY_ID,
        memberId: MEMBER_ID,
      }),
    ).toBe(
      `/groups/${GROUP_ID}/history?month=2026-09&type=expense&category=${CATEGORY_ID}&member=${MEMBER_ID}`,
    );
  });

  it("pathとqueryの値をURL encodeする (AC-ANA-019-1)", () => {
    expect(
      createAnalyticsCategoryHistoryUrl({
        groupId: "a/b",
        month: "2026-09",
        categoryId: "c&d=e",
        memberId: "f g",
      }),
    ).toBe(
      "/groups/a%2Fb/history?month=2026-09&type=expense&category=c%26d%3De&member=f+g",
    );
  });
});
