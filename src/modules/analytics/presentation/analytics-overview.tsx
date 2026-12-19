import Link from "next/link";

import type {
  AnalyticsBudgetProgress,
  AnalyticsOverviewInvalid,
  AnalyticsOverviewReady,
} from "../application/analytics-types";
import type { AnalyticsScope } from "../domain/analytics-input";
import {
  formatAnalyticsJpy,
  formatAnalyticsSignedJpy,
} from "../domain/analytics-jpy";
import { formatAnalyticsMonth } from "../domain/analytics-month";
import { analyticsPresetStart } from "../domain/analytics-details-input";
import { createAnalyticsCategoryHistoryUrl } from "../domain/analytics-history-link";
import { AnalyticsCategoryChart } from "./analytics-category-chart";
import { AnalyticsMemberPicker } from "./analytics-member-picker";

import styles from "./analytics.module.css";

// 月・集計対象をquery文字列にした概要分析URLを組み立てる (AC-ANA-005-1)
function createAnalyticsUrl(
  groupId: string,
  input: Readonly<{ month: string; scope: AnalyticsScope; memberId?: string }>,
): string {
  const search = new URLSearchParams({
    month: input.month,
    scope: input.scope,
  });
  if (input.scope === "member" && input.memberId) {
    search.set("member", input.memberId);
  }
  return `/groups/${encodeURIComponent(groupId)}/analytics?${search.toString()}`;
}

// 前月との差額だけを1行のテキストで示し、比率は表示しない (AC-ANA-003-1、AC-ANA-003-2)
function comparisonText(diffMinor: number): string {
  return `前月比 ${formatAnalyticsSignedJpy(diffMinor)}`;
}

type MetricProps = Readonly<{
  label: string;
  amountText: string;
  comparisonText: string;
  isPrimary?: boolean;
  isNegative?: boolean;
}>;

// 1指標の金額と前月比較。金額は省略せず、増減は符号で示して色に依存させない
function AnalyticsMetric({
  label,
  amountText,
  comparisonText: comparison,
  isPrimary = false,
  isNegative = false,
}: MetricProps) {
  const className = [
    styles["analytics-metric"],
    isPrimary ? styles["is-primary"] : "",
    isNegative ? styles["is-negative"] : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    // biome-ignore lint/a11y/useSemanticElements: fieldsetはform制御のグループ化用であり、金額と前月比の読み上げ単位にはARIAのgroupを使う
    <div aria-label={label} className={className} role="group">
      <p className={styles["analytics-metric-label"]}>{label}</p>
      <strong className={styles["analytics-metric-amount"]}>
        {amountText}
      </strong>
      <p className={styles["analytics-metric-comparison"]}>{comparison}</p>
    </div>
  );
}

// グループ対象で予算がある月だけ表示する進捗。状態はラベルで示し、同じ月の予算画面へ遷移できる (AC-ANA-011-1、AC-BUD-010-1)
function AnalyticsBudget({
  budget,
  groupId,
  month,
}: Readonly<{
  budget: AnalyticsBudgetProgress;
  groupId: string;
  month: string;
}>) {
  const remaining =
    budget.remainingMinor < 0
      ? `超過 ${formatAnalyticsJpy(-budget.remainingMinor)}`
      : `残り ${formatAnalyticsJpy(budget.remainingMinor)}`;
  return (
    // biome-ignore lint/a11y/useSemanticElements: 予算進捗もform制御ではないため、fieldsetではなくARIAのgroupで読み上げ単位を示す
    <div
      aria-label="予算"
      className={styles["analytics-budget"]}
      data-status={budget.status}
      role="group"
    >
      <p className={styles["analytics-budget-heading"]}>
        <span className={styles["analytics-metric-label"]}>予算</span>
        <span className={styles["analytics-budget-status"]}>
          {budget.statusLabel}
        </span>
      </p>
      <p className={styles["analytics-budget-limit"]}>
        {`予算 ${formatAnalyticsJpy(budget.limitMinor)} ／ 実績 ${formatAnalyticsJpy(budget.usedMinor)}`}
      </p>
      <p className={styles["analytics-budget-progress"]}>
        {`${remaining}（消化 ${budget.usedPercent}%）`}
      </p>
      <Link
        className={styles["analytics-budget-link"]}
        href={`/groups/${encodeURIComponent(groupId)}/budgets?month=${month}`}
      >
        予算の詳細を見る
      </Link>
    </div>
  );
}

type ScopeNavigationProps = Readonly<{
  data: AnalyticsOverviewReady;
  isSelfActive: boolean;
}>;

// 自分以外のアクティブメンバー数で3枠目を切り替える集計対象ナビゲーション (AC-ANA-005-3)
// 0人は2枠、1人はメンバー名の直接リンク、2人以上はホームカレンダーと同じ選択欄にして枠を折り返さない
// 枠幅は枠数にかかわらずCSSで等分し、componentから修飾classを付けない (AC-CAL-004-3)
function ScopeNavigation({ data, isSelfActive }: ScopeNavigationProps) {
  const others = data.members.filter((member) => !member.isCurrentUser);
  const navClassName = styles["analytics-scope-nav"];
  const memberHref = (membershipId: string) =>
    createAnalyticsUrl(data.group.id, {
      month: data.month,
      scope: "member",
      memberId: membershipId,
    });
  // 「自分」枠が選択状態のときは、選択欄側を選択扱いにしない
  const isOtherSelected =
    data.scope === "member" && !isSelfActive && !!data.selectedMemberId;
  const onlyOther = others.length === 1 ? others[0] : undefined;

  return (
    <nav aria-label="分析の集計対象" className={navClassName}>
      <Link
        aria-current={data.scope === "group" ? "page" : undefined}
        className={data.scope === "group" ? "is-active" : undefined}
        href={createAnalyticsUrl(data.group.id, {
          month: data.month,
          scope: "group",
        })}
      >
        グループ
      </Link>
      <Link
        aria-current={isSelfActive ? "page" : undefined}
        className={isSelfActive ? "is-active" : undefined}
        href={createAnalyticsUrl(data.group.id, {
          month: data.month,
          scope: "self",
        })}
      >
        自分
      </Link>
      {onlyOther ? (
        <Link
          aria-current={
            data.selectedMemberId === onlyOther.membershipId
              ? "page"
              : undefined
          }
          className={
            data.selectedMemberId === onlyOther.membershipId
              ? "is-active"
              : undefined
          }
          href={memberHref(onlyOther.membershipId)}
        >
          {onlyOther.displayName}
        </Link>
      ) : null}
      {others.length >= 2 ? (
        <AnalyticsMemberPicker
          isActive={isOtherSelected}
          options={others.map((member) => ({
            membershipId: member.membershipId,
            label: member.displayName,
            href: memberHref(member.membershipId),
            isSelected: data.selectedMemberId === member.membershipId,
          }))}
          summaryLabel={
            isOtherSelected
              ? (data.selectedMemberLabel ?? "メンバー")
              : "メンバー"
          }
        />
      ) : null}
    </nav>
  );
}

// 月移動・集計対象・指標・カテゴリ内訳を縦に並べた概要分析画面
export function AnalyticsOverview({
  data,
}: Readonly<{ data: AnalyticsOverviewReady }>) {
  const groupBase = `/groups/${encodeURIComponent(data.group.id)}`;
  const sharedSelection = {
    scope: data.scope,
    ...(data.selectedMemberId ? { memberId: data.selectedMemberId } : {}),
  } as const;
  const currentMembership = data.members.find((member) => member.isCurrentUser);
  const isSelfActive =
    data.scope === "self" ||
    (data.scope === "member" &&
      data.selectedMemberId === currentMembership?.membershipId);
  const targetLabel =
    data.scope === "group"
      ? "グループ全体"
      : `${data.selectedMemberLabel ?? currentMembership?.displayName ?? "自分"}`;
  // 履歴でも分析と同じ対象の支出額を見られるよう、自分・指定メンバー対象は支出した人で絞り込む (AC-ANA-019-1)
  const historyMemberId =
    data.scope === "self"
      ? currentMembership?.membershipId
      : data.scope === "member"
        ? data.selectedMemberId
        : undefined;
  // 対象メンバーを特定できないときは、金額と一致しない履歴へ誘導しないようリンクにしない
  const canLinkCategoryHistory =
    data.scope === "group" || historyMemberId !== undefined;
  const calendarUrl = `${groupBase}?month=${data.month}&scope=${data.scope === "member" && data.selectedMemberId ? `member&member=${data.selectedMemberId}` : data.scope}`;

  return (
    <div className={styles["analytics-layout"]}>
      <header className={styles["analytics-month-navigation"]}>
        <Link
          aria-label={`${formatAnalyticsMonth(data.previousMonth)}を表示`}
          href={createAnalyticsUrl(data.group.id, {
            month: data.previousMonth,
            ...sharedSelection,
          })}
        >
          ‹
        </Link>
        <div>
          <p className="eyebrow">月間サマリー</p>
          <h2>{formatAnalyticsMonth(data.month)}</h2>
        </div>
        <Link
          aria-label={`${formatAnalyticsMonth(data.nextMonth)}を表示`}
          href={createAnalyticsUrl(data.group.id, {
            month: data.nextMonth,
            ...sharedSelection,
          })}
        >
          ›
        </Link>
      </header>

      <ScopeNavigation data={data} isSelfActive={isSelfActive} />

      <section
        aria-label={`${targetLabel}の月間指標`}
        className={styles["analytics-metrics"]}
      >
        <AnalyticsMetric
          amountText={formatAnalyticsJpy(data.totals.expenseTotal)}
          comparisonText={comparisonText(data.expenseComparison.diffMinor)}
          isPrimary
          label="支出"
        />
        <AnalyticsMetric
          amountText={formatAnalyticsJpy(data.totals.incomeTotal)}
          comparisonText={comparisonText(data.incomeComparison.diffMinor)}
          label="収入"
        />
        <AnalyticsMetric
          amountText={formatAnalyticsSignedJpy(data.totals.balance)}
          comparisonText={comparisonText(data.balanceDiffMinor)}
          isNegative={data.totals.balance < 0}
          label="収支"
        />
      </section>

      {data.budget ? (
        <AnalyticsBudget
          budget={data.budget}
          groupId={data.group.id}
          month={data.month}
        />
      ) : null}

      {data.expenseByCategory.length > 0 ? (
        <section className={styles["analytics-category"]}>
          <AnalyticsCategoryChart
            heading="支出カテゴリ"
            {...(canLinkCategoryHistory ? { hint: "タップで履歴を表示" } : {})}
            items={data.expenseByCategory.map((category) => ({
              key: category.categoryId,
              name: category.name,
              color: category.color,
              amountMinor: category.amountMinor,
              sharePercent: category.sharePercent,
              ...(canLinkCategoryHistory
                ? {
                    href: createAnalyticsCategoryHistoryUrl({
                      groupId: data.group.id,
                      month: data.month,
                      categoryId: category.categoryId,
                      ...(historyMemberId ? { memberId: historyMemberId } : {}),
                    }),
                  }
                : {}),
            }))}
            listLabel="支出カテゴリの内訳"
          />
        </section>
      ) : (
        <p className={styles["analytics-empty-message"]}>
          この月の取引はまだありません。
        </p>
      )}

      <nav aria-label="関連する画面" className={styles["analytics-links"]}>
        <Link
          href={`${groupBase}/analytics/details?start=${analyticsPresetStart(data.month, 6)}&end=${data.month}&scope=${data.scope}${data.scope === "member" && data.selectedMemberId ? `&member=${data.selectedMemberId}` : ""}`}
        >
          詳細な統計を見る
        </Link>
        <Link href={calendarUrl}>この月のカレンダーを見る</Link>
        <Link href={`${groupBase}/history?month=${data.month}`}>
          この月の履歴を見る
        </Link>
        <Link href={`${groupBase}/assets`}>資産推移を見る</Link>
      </nav>
    </div>
  );
}

// 表示条件が不正なときのエラー表示と、当月・グループ表示へ戻るリンク (AC-ANA-005-2)
export function AnalyticsValidationError({
  data,
}: Readonly<{ data: AnalyticsOverviewInvalid }>) {
  return (
    <section className="calendar-validation-error" role="alert">
      <p className="eyebrow">表示条件を確認してください</p>
      <h2>分析を表示できません</h2>
      <p>
        月、集計対象またはメンバーの指定が正しくありません。取引データは読み込んでいません。
      </p>
      <Link
        className="primary-link"
        href={createAnalyticsUrl(data.groupId, {
          month: data.currentMonth,
          scope: "group",
        })}
      >
        今月のグループ表示へ戻る
      </Link>
    </section>
  );
}
