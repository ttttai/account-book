import {
  createGroup,
  currentMonthInGroupTimezone,
  registerExpense,
} from "./support/app-actions";
import { expect, test } from "./support/fixtures";

// E2E-017 概要分析の支出カテゴリから絞り込み済みの履歴へ遷移する（ANA-019）
test("E2E-017 分析の支出カテゴリをタップすると同じ月・カテゴリの履歴が開く", async ({
  memberPage,
}) => {
  const groupId = await createGroup(memberPage, "E2E カテゴリ履歴");
  await registerExpense(memberPage, {
    groupId,
    amount: 4000,
    categoryName: "食費",
    memo: "E2E 食費の取引",
  });
  await registerExpense(memberPage, {
    groupId,
    amount: 1500,
    categoryName: "交通",
    memo: "E2E 交通の取引",
  });
  const month = currentMonthInGroupTimezone();

  await memberPage.goto(`/groups/${groupId}/analytics`);
  const categoryList = memberPage.getByRole("list", {
    name: "支出カテゴリの内訳",
  });
  const foodRow = categoryList.getByRole("link", { name: /食費/ });
  // 押せる行であることを見出し直下の説明文で伝える (AC-ANA-019-2)
  await expect(memberPage.getByText("タップで履歴を表示")).toBeVisible();
  // 行全体が44px以上のタップ領域になる (AC-ANA-019-2)
  const box = await foodRow.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

  // 表示形式の切替は遷移せず、切替後も同じリンク先を保つ (AC-ANA-014-1, AC-ANA-019-2)
  const href = await foodRow.getAttribute("href");
  await memberPage.getByRole("button", { name: "棒グラフ" }).click();
  await expect(memberPage).toHaveURL(
    new RegExp(`/groups/${groupId}/analytics`),
  );
  await expect(foodRow).toHaveAttribute("href", href ?? "");

  await foodRow.click();
  await expect(memberPage).toHaveURL(
    new RegExp(
      `/groups/${groupId}/history\\?month=${month}&type=expense&category=[0-9a-f-]{36}$`,
    ),
  );
  // 月・支出・カテゴリが適用され、そのカテゴリの取引だけが並ぶ (AC-ANA-019-3)
  const historyRows = memberPage.getByRole("region", {
    name: "取引履歴の一覧",
  });
  await expect(historyRows).toContainText("E2E 食費の取引");
  await expect(historyRows).not.toContainText("E2E 交通の取引");
  await expect(historyRows.getByRole("link")).toHaveCount(1);

  // 自分対象の分析からは「支出した人」の絞り込みも引き継ぐ (AC-ANA-019-1)
  await memberPage.goto(
    `/groups/${groupId}/analytics?month=${month}&scope=self`,
  );
  await memberPage
    .getByRole("list", { name: "支出カテゴリの内訳" })
    .getByRole("link", { name: /交通/ })
    .click();
  await expect(memberPage).toHaveURL(
    new RegExp(
      `/history\\?month=${month}&type=expense&category=[0-9a-f-]{36}&member=[0-9a-f-]{36}$`,
    ),
  );
  await expect(historyRows).toContainText("E2E 交通の取引");
  await expect(historyRows).not.toContainText("E2E 食費の取引");
});
