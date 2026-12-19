export type AnalyticsCategoryHistoryLink = Readonly<{
  groupId: string;
  month: string;
  categoryId: string;
  /** 自分・指定メンバー対象のときだけ渡す。履歴の「支出した人」の絞り込みになる */
  memberId?: string;
}>;

// 概要分析の支出カテゴリ行から開く、同じ月・カテゴリ・集計対象で絞り込んだ履歴のURLを組み立てる (AC-ANA-019-1)
export function createAnalyticsCategoryHistoryUrl(
  link: AnalyticsCategoryHistoryLink,
): string {
  const search = new URLSearchParams({
    month: link.month,
    type: "expense",
    category: link.categoryId,
  });
  if (link.memberId) search.set("member", link.memberId);
  return `/groups/${encodeURIComponent(link.groupId)}/history?${search.toString()}`;
}
