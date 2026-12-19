import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";

const root = new URL("../../", import.meta.url);

async function read(path) {
  return readFile(new URL(path, root), "utf8");
}

async function exists(path) {
  try {
    await stat(new URL(path, root));
    return true;
  } catch {
    return false;
  }
}

test("概要・詳細分析仕様を正本として承認記録に紐付ける (ANA-001〜ANA-012)", async () => {
  assert.equal(await exists("specs/12-analytics-and-reporting.md"), true);

  const specification = await read("specs/12-analytics-and-reporting.md");
  const requirements = await read("specs/01-product-requirements.md");
  const useCases = await read("specs/02-use-cases.md");
  const review = await read("specs/09-spec-review.md");
  const detailsReview = await read(
    "specs/reviews/2026-09-03-analytics-details.md",
  );

  assert.match(specification, /getAnalyticsPeriodSummary/);
  assert.match(requirements, /^- `ANA-001`/m);
  assert.match(requirements, /^- `ANA-012`/m);
  assert.match(requirements, /^- `ANA-006`/m);
  assert.match(requirements, /^- `ANA-008`/m);
  assert.match(useCases, /^- `AC-ANA-001-1`/m);
  assert.match(useCases, /^- `AC-ANA-012-2`/m);
  assert.match(review, /### R-068/);
  assert.match(detailsReview, /状態: 実装確認済み/);
  assert.match(detailsReview, /関連ID: 追加: ANA-006〜ANA-008/);
  assert.match(detailsReview, /AC-ANA-012-3/);
});

test("分析queryをserver-only認可境界へ隔離する", async () => {
  const context = await read(
    "src/modules/analytics/application/analytics-context.ts",
  );
  const loader = await read(
    "src/modules/analytics/application/load-analytics-months.ts",
  );
  const readContext = await read(
    "src/modules/groups/application/group-read-context.ts",
  );
  const transactions = await read(
    "src/modules/transactions/application/list-monthly-transactions.ts",
  );

  for (const source of [context, loader, readContext, transactions]) {
    assert.match(source, /import "server-only"/);
    assert.doesNotMatch(source, /SERVICE_ROLE|unstable_cache|fetch\(/);
  }
  // 認証・所属確認と取引の読み取りは共有境界に任せ、分析module内では対象判定と集計だけを持つ
  assert.match(context, /resolveAnalyticsTarget/);
  assert.match(context, /status === "active"/);
  assert.doesNotMatch(context, /auth\.getClaims\(\)|\.from\(/);
  assert.match(loader, /listMonthlyTransactions/);
  assert.doesNotMatch(loader, /\.from\("transactions"\)/);
  assert.match(readContext, /auth\.getClaims\(\)/);
  assert.match(readContext, /getAllowedGoogleUserId/);
  assert.match(readContext, /\.eq\("status", "active"\)/);
  assert.match(transactions, /\.from\("transactions"\)/);
  assert.match(transactions, /\.eq\("type", "expense"\)/);
  assert.match(transactions, /\.eq\("type", "income"\)/);
  assert.match(transactions, /\.is\("deleted_at", null\)/);
  assert.match(transactions, /\.gte\("transaction_date"/);
  assert.match(transactions, /\.lt\("transaction_date"/);
});

test("画面とレポートが同じ認可済み集計を共有する (ANA-012)", async () => {
  const overview = await read(
    "src/modules/analytics/application/get-analytics-overview.ts",
  );
  const periodSummary = await read(
    "src/modules/analytics/application/get-analytics-period-summary.ts",
  );
  const server = await read("src/modules/analytics/server.ts");

  for (const source of [overview, periodSummary]) {
    assert.match(source, /resolveGroupReadContext/);
    assert.match(source, /loadAnalyticsMonths/);
    // 集計の再実装を各queryへ書かない
    assert.doesNotMatch(source, /\.from\("transactions"\)/);
  }
  assert.match(server, /getAnalyticsOverview/);
  assert.match(server, /getAnalyticsPeriodSummary/);
});

test("期間サマリーを最大24か月へ制限する (AC-ANA-012-2)", async () => {
  const month = await read("src/modules/analytics/domain/analytics-month.ts");

  assert.match(month, /MAX_ANALYTICS_MONTHS\s*=\s*24/);
});

test("分析routeはanalyticsモジュールの公開境界だけを使う", async () => {
  assert.equal(
    await exists("src/app/groups/[groupId]/analytics/page.tsx"),
    true,
  );

  const page = await read("src/app/groups/[groupId]/analytics/page.tsx");

  assert.match(page, /@\/modules\/analytics\/server/);
  assert.match(page, /@\/modules\/analytics\/presentation/);
  assert.match(page, /searchParams: Promise/);
  assert.doesNotMatch(
    page,
    /@\/modules\/analytics\/(?:application|domain|infrastructure)\//,
  );
  assert.doesNotMatch(page, /fetch\([^)]+\/api\//);
});

test("分析routeにloadingとerror境界を置く", async () => {
  const loading = await read("src/app/groups/[groupId]/analytics/loading.tsx");
  const error = await read("src/app/groups/[groupId]/analytics/error.tsx");

  assert.match(loading, /aria-busy="true"/);
  assert.match(error, /^"use client";/m);
  assert.match(error, /retry\(\)/);
});

test("詳細分析routeは公開境界、Promise searchParams、固有loadingを使う", async () => {
  const pagePath = "src/app/groups/[groupId]/analytics/details/page.tsx";
  const loadingPath = "src/app/groups/[groupId]/analytics/details/loading.tsx";
  assert.equal(await exists(pagePath), true);
  assert.equal(await exists(loadingPath), true);

  const page = await read(pagePath);
  const loading = await read(loadingPath);
  const server = await read("src/modules/analytics/server.ts");

  assert.match(page, /searchParams: Promise/);
  assert.match(page, /getAnalyticsDetails/);
  assert.match(page, /@\/modules\/analytics\/server/);
  assert.match(page, /@\/modules\/analytics\/presentation/);
  assert.doesNotMatch(page, /fetch\([^)]+\/api\//);
  assert.match(loading, /aria-busy="true"/);
  assert.match(server, /getAnalyticsDetails/);
});

test("詳細分析は共有月次読み取りを1回だけ使い、独自DB queryを持たない", async () => {
  const details = await read(
    "src/modules/analytics/application/get-analytics-details.ts",
  );
  assert.match(details, /loadAnalyticsTransactionInputs/);
  assert.match(details, /aggregateAnalyticsMonths/);
  assert.doesNotMatch(details, /\.from\("transactions"\)|fetch\(/);
});

test("分析スタイルを機能のCSS Modulesへ置く (NFR-MNT-010)", async () => {
  const globalCss = await read("src/app/styles.css");
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );
  const component = await read(
    "src/modules/analytics/presentation/analytics-overview.tsx",
  );

  assert.match(component, /import styles from ".\/analytics.module.css"/);
  assert.doesNotMatch(globalCss, /\.analytics-metric(?![a-zA-Z0-9_-])/);
  assert.doesNotMatch(globalCss, /\.analytics-category(?![a-zA-Z0-9_-])/);
  // 320px幅で横scrollを出さず、44px以上のタップ領域を保つ (AC-ANA-009-2)
  assert.match(moduleCss, /min-width:\s*0;/);
  assert.match(moduleCss, /min-height:\s*44px;/);
  // 横scrollは月別数値表を包む領域の内側だけに限り、カード列やページ全体には使わない (AC-ANA-009-2, AC-ANA-009-6)
  assert.doesNotMatch(
    moduleCss.replace(/\.details-table-scroll \{[^}]*\}/, ""),
    /overflow-x:\s*(?:auto|scroll)/,
  );
  // 1280pxでは同じ情報構造を複数カラムへ適応させる (AC-ANA-009-3)
  assert.match(moduleCss, /@media \(min-width: 900px\)/);
});

test("カテゴリ一覧は1カテゴリ1行で、概要分析は全件を丸めずに渡す (AC-ANA-004-1, AC-ANA-014-4)", async () => {
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );
  const chart = await read(
    "src/modules/analytics/presentation/analytics-category-chart.tsx",
  );
  const overview = await read(
    "src/modules/analytics/presentation/analytics-overview.tsx",
  );
  const query = await read(
    "src/modules/analytics/application/get-analytics-overview.ts",
  );
  const specification = await read("specs/12-analytics-and-reporting.md");
  const useCases = await read("specs/02-use-cases.md");

  assert.match(specification, /全件表示/);
  assert.match(useCases, /^- `AC-ANA-014-4`/m);
  // 構成比だけの行（note）を作らず、名称・金額・構成比を同じ段落に置く
  assert.doesNotMatch(chart, /analytics-category-note/);
  assert.match(chart, /analytics-category-share/);
  assert.doesNotMatch(chart, /note\?:/);
  // 名称だけを省略し、金額と構成比は折り返さない
  const name = moduleCss.match(/\.analytics-category-name\s*\{([^}]*)\}/s)?.[1];
  const amount = moduleCss.match(
    /\.analytics-category-amount,\s*\.analytics-category-share\s*\{([^}]*)\}/s,
  )?.[1];
  assert.ok(name, ".analytics-category-nameの規則が必要です");
  assert.ok(amount, "金額・構成比の共通規則が必要です");
  assert.match(name, /min-width:\s*0;/);
  assert.match(name, /text-overflow:\s*ellipsis;/);
  assert.match(name, /white-space:\s*nowrap;/);
  assert.match(amount, /flex:\s*0 0 auto;/);
  assert.match(amount, /white-space:\s*nowrap;/);
  // 概要分析は上位5件へ丸めず、詳細分析と同じ全件DTOを描く
  assert.doesNotMatch(query, /summarizeCategoryBreakdown/);
  assert.match(query, /summarizeCategoryShares/);
  assert.match(overview, /data\.expenseByCategory/);
  assert.doesNotMatch(overview, /その他のカテゴリ|categoryBreakdown/);
});

test("分析の集計対象枠は折り返さず、選択欄は選択後に閉じる (AC-ANA-005-3, AC-ANA-005-4)", async () => {
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );
  const overview = await read(
    "src/modules/analytics/presentation/analytics-overview.tsx",
  );
  const picker = await read(
    "src/modules/analytics/presentation/analytics-member-picker.tsx",
  );

  // 枠を複数行へ折り返さず、枠数にかかわらず等幅の列へ分ける（AC-CAL-004-3と同じ規則）
  const scopeNav = moduleCss.match(/\.analytics-scope-nav \{[^}]*\}/)?.[0];
  assert.ok(scopeNav);
  assert.doesNotMatch(scopeNav, /flex-wrap|grid-template-columns/);
  assert.match(scopeNav, /display:\s*grid;/);
  assert.match(scopeNav, /grid-auto-flow: column;/);
  assert.match(scopeNav, /grid-auto-columns: minmax\(0, 1fr\);/);
  assert.match(moduleCss, /\.analytics-member-picker \{[^}]*min-width: 0;/);
  assert.doesNotMatch(moduleCss, /has-member-slot/);
  assert.match(
    moduleCss,
    /\.analytics-member-picker > summary::after \{[^}]*content: "";/,
  );
  assert.doesNotMatch(overview, /has-member-slot/);
  // 選択欄はカレンダーと同じdetails/summaryで、moduleを越えてcalendarのpresentationをimportしない
  assert.match(overview, /AnalyticsMemberPicker/);
  assert.doesNotMatch(overview, /modules\/calendar/);
  assert.doesNotMatch(picker, /modules\/calendar/);
  assert.match(picker, /^"use client";/m);
  assert.match(picker, /<details/);
  assert.doesNotMatch(picker, /<details[^>]*\sopen=/);
  assert.match(picker, /onClick=\{closePicker\}/);
  assert.match(picker, /picker\.open = false/);
  // 候補一覧は選択欄の中だけを縦scrollさせ、pageを横scrollさせない
  assert.match(
    moduleCss,
    /\.analytics-member-options \{[^}]*overflow-y:\s*auto;/,
  );
});

test("詳細分析の月入力欄はWebKitでも列幅に収まり、累積収支は純関数とServer Componentで描く (AC-ANA-009-7, AC-ANA-013-1〜3)", async () => {
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );
  const details = await read(
    "src/modules/analytics/presentation/analytics-details.tsx",
  );
  const savings = await read(
    "src/modules/analytics/domain/analytics-savings.ts",
  );

  // WebKitの日付入力は固有幅を持つため、appearanceを外して列幅へ収める
  const monthInput = moduleCss.match(
    /\.details-filter-form input\[type="month"\] \{[^}]*\}/,
  )?.[0];
  assert.ok(monthInput, 'input[type="month"]向けの規則が必要です');
  assert.match(monthInput, /appearance:\s*none;/);
  assert.match(monthInput, /text-align:\s*left;/);
  assert.match(
    moduleCss,
    /input\[type="month"\]::-webkit-date-and-time-value \{[^}]*\}/,
  );
  // 累積収支の計算と座標は純関数に置き、componentはClient化せずSVGを描く
  assert.match(savings, /export function accumulateAnalyticsBalance/);
  // 貯金額の座標は月別推移の純関数へ統合し、独立した貯金額の推移セクションは置かない (review: 2026-09-13-analytics-details-layout)
  assert.doesNotMatch(savings, /scaleAnalyticsSavingsChart/);
  assert.doesNotMatch(details, /^"use client";/m);
  assert.doesNotMatch(details, /data-details-chart="savings"|貯金額の推移/);
  // 赤字の棒は支出と同じ赤系のtokenで塗る (review: 2026-09-04-analytics-savings-trend-negative-color, 2026-09-14-dark-theme)
  assert.match(
    moduleCss,
    /i\[data-trend-bar="savings"\]\[data-chart-bar="negative"\] \{[^}]*background:\s*var\(--chart-expense\);/,
  );
  assert.doesNotMatch(details, /cumulativeBalance\s*[+-]=|reduce\(/);
});

test("分析は集計テーブルとRoute Handlerを追加しない", async () => {
  const migrations = await readdir(new URL("supabase/migrations/", root));

  assert.equal(
    migrations.some((file) => /analytic/i.test(file)),
    false,
  );
  assert.equal(
    await exists("src/app/api/v1/groups/[groupId]/analytics"),
    false,
  );
});

test("カテゴリ別支出は円グラフ既定でclient側だけで横棒へ切り替え、角度は純関数で求める (ANA-014, AC-ANA-014-1〜3)", async () => {
  const requirements = await read("specs/01-product-requirements.md");
  const useCases = await read("specs/02-use-cases.md");
  const specification = await read("specs/12-analytics-and-reporting.md");
  const review = await read(
    "specs/reviews/2026-09-07-analytics-category-pie-chart.md",
  );
  const chart = await read(
    "src/modules/analytics/presentation/analytics-category-chart.tsx",
  );
  const geometry = await read(
    "src/modules/analytics/domain/analytics-category-chart.ts",
  );
  const overview = await read(
    "src/modules/analytics/presentation/analytics-overview.tsx",
  );
  const details = await read(
    "src/modules/analytics/presentation/analytics-details.tsx",
  );
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );

  assert.match(requirements, /^- `ANA-014`/m);
  assert.match(useCases, /^- `AC-ANA-014-3`/m);
  assert.match(specification, /### 5.3 カテゴリ別支出の表示形式/);
  assert.match(review, /状態: (承認済み|実装確認済み)/);
  assert.match(review, /関連ID: 追加: ANA-014/);

  // 切替はClient Componentのローカル状態だけで行い、遷移・再取得を伴わない
  assert.match(chart, /^"use client";/m);
  assert.match(chart, /useState<AnalyticsCategoryChartMode>\("pie"\)/);
  // next/linkは一覧の行から履歴への遷移（ANA-019）だけに使う。切替はbuttonのままrouter・formを使わない
  assert.doesNotMatch(chart, /next\/form|next\/navigation/);
  assert.doesNotMatch(chart, /<form|localStorage/);
  assert.equal(chart.match(/<Link\b/g)?.length, 1);
  assert.match(chart, /onClick=\{\(\) => setMode\("pie"\)\}\s+type="button"/);
  assert.match(chart, /onClick=\{\(\) => setMode\("bar"\)\}\s+type="button"/);
  assert.match(chart, /aria-label="支出カテゴリの表示形式"/);
  assert.match(chart, /aria-pressed=/);
  assert.match(chart, /aria-hidden="true"/);
  // 角度と座標はdomainの純関数が返し、描画側は計算しない
  assert.match(geometry, /export function layoutAnalyticsPie/);
  assert.match(geometry, /export function describeAnalyticsPieSlice/);
  assert.match(chart, /layoutAnalyticsPie\(/);
  assert.match(chart, /describeAnalyticsPieSlice\(/);
  assert.doesNotMatch(chart, /Math\.(cos|sin|PI)/);
  // 概要・詳細の両画面が同じ部品を使う
  assert.match(overview, /<AnalyticsCategoryChart/);
  assert.match(details, /<AnalyticsCategoryChart/);
  // 扇形と色の印はstyles.cssのtokenで塗り、切替ボタンは44px以上 (AC-ANA-014-3)
  assert.match(moduleCss, /fill:\s*var\(--category-color/);
  const toggleButton = moduleCss.match(
    /\.analytics-chart-toggle (?:>\s*)?button\s*\{[^}]*\}/,
  )?.[0];
  assert.ok(toggleButton, ".analytics-chart-toggle button の規則が必要");
  assert.match(toggleButton, /min-height:\s*44px;/);
  assert.match(toggleButton, /min-width:\s*44px;/);
});

test("月別推移は支出既定の縦棒グラフをclient側だけで収入へ切り替え、座標は純関数で求める (ANA-015, AC-ANA-015-1〜3)", async () => {
  const requirements = await read("specs/01-product-requirements.md");
  const useCases = await read("specs/02-use-cases.md");
  const specification = await read("specs/12-analytics-and-reporting.md");
  const review = await read(
    "specs/reviews/2026-09-07-analytics-monthly-trend-chart.md",
  );
  const chart = await read(
    "src/modules/analytics/presentation/analytics-monthly-trend-chart.tsx",
  );
  const layout = await read(
    "src/modules/analytics/domain/analytics-trend-chart.ts",
  );
  const details = await read(
    "src/modules/analytics/presentation/analytics-details.tsx",
  );
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );

  assert.match(requirements, /^- `ANA-015`/m);
  assert.match(useCases, /^- `AC-ANA-015-3`/m);
  assert.match(specification, /### 5.4 月別推移の表示形式/);
  assert.match(review, /状態: (承認済み|実装確認済み)/);
  assert.match(review, /関連ID: 追加: ANA-015/);

  // 切替はClient Componentのローカル状態だけで行い、遷移・再取得・URL変更を伴わない
  assert.match(chart, /^"use client";/m);
  assert.match(chart, /useState<AnalyticsTrendSeries>\("expense"\)/);
  assert.doesNotMatch(chart, /next\/link|next\/form|next\/navigation/);
  assert.doesNotMatch(chart, /href=|<form|localStorage/);
  assert.match(chart, /aria-label="月別推移の系列"/);
  assert.match(chart, /aria-pressed=/);
  assert.match(chart, /aria-hidden="true"/);
  assert.match(chart, /data-details-chart="trend"/);
  // 座標と最大値はdomainの純関数が返し、描画側は金額を計算しない
  assert.match(layout, /export function layoutAnalyticsTrendChart/);
  assert.match(chart, /layoutAnalyticsTrendChart\(/);
  assert.doesNotMatch(chart, /Math\.(max|min|round)|\/ *max|reduce\(/);
  // 詳細分析のServer Componentは月別DTOを渡すだけで、Client化しない
  assert.match(details, /<AnalyticsMonthlyTrendChart/);
  assert.doesNotMatch(details, /^"use client";/m);
  assert.doesNotMatch(details, /data-details-bar="(expense|income)"/);
  assert.doesNotMatch(details, /maxMonthlyAmount/);
  // 支出は赤系、収入は緑系で塗り、切替ボタンは既存の44px以上の規則を共有する (AC-ANA-015-2、3)
  assert.match(
    moduleCss,
    /\[data-trend-bar="expense"\] \{[^}]*background:\s*var\(--chart-expense\);/,
  );
  assert.match(
    moduleCss,
    /\[data-trend-bar="income"\] \{[^}]*background:\s*var\(--chart-income\);/,
  );
  assert.match(chart, /analytics-chart-toggle/);
});

test("詳細分析の表示条件は選択と同時に反映し、pushStateでURLへ保存し、薄いServer Actionで結果だけを取り直す (ANA-016, AC-ANA-008-5, AC-ANA-016-1〜4)", async () => {
  const view = await read(
    "src/modules/analytics/presentation/analytics-details-view.tsx",
  );
  const actions = await read("src/modules/analytics/presentation/actions.ts");
  const details = await read(
    "src/modules/analytics/presentation/analytics-details.tsx",
  );
  const entry = await read("src/modules/analytics/presentation.ts");
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );
  const review = await read(
    "specs/reviews/2026-09-12-analytics-details-instant-filters.md",
  );
  const requirements = await read("specs/01-product-requirements.md");
  const useCases = await read("specs/02-use-cases.md");
  const nfr = await read("specs/06-non-functional-requirements.md");

  assert.match(review, /状態: (承認済み|実装確認済み)/);
  assert.match(requirements, /^- `ANA-016`/m);
  assert.match(useCases, /^- `AC-ANA-008-5`/m);
  assert.match(useCases, /^- `AC-ANA-016-4`/m);
  assert.match(nfr, /^- `NFR-PERF-008`/m);

  // 表示条件はClient Componentで、GET form送信・routerによる全画面遷移を使わずpushStateでURLへ保存する
  assert.match(view, /^"use client";/m);
  assert.match(view, /window\.history\.pushState/);
  assert.match(view, /addEventListener\("popstate"/);
  assert.doesNotMatch(
    view,
    /router\.(?:push|replace|refresh)|next\/form|next\/navigation/,
  );
  assert.doesNotMatch(view, />\s*表示する\s*<|選択しない/);
  assert.match(view, /aria-busy=/);
  assert.match(view, /aria-current=/);
  assert.match(view, /aria-expanded=/);
  assert.match(view, /applyAnalyticsDetailsFilterAction\(/);
  assert.match(entry, /analytics-details-view/);

  // Server Actionは既存の認可済み集計サービスをそのまま呼び、金額を再計算しない
  assert.match(actions, /^"use server";/m);
  assert.match(actions, /getAnalyticsDetails\(/);
  assert.doesNotMatch(actions, /\.from\(|fetch\(|reduce\(/);

  // 集計結果の描画はClient化せずに残し、見出しの月数は月別行数から取る。月別表はカード化せず内側scrollで包む
  assert.doesNotMatch(details, /^"use client";/m);
  assert.doesNotMatch(
    details,
    /next\/form|>\s*表示する\s*<|期間の(?:支出|収入|収支)"/,
  );
  assert.match(details, /data\.months\.length\}か月/);
  assert.match(details, /details-table-scroll/);
  assert.doesNotMatch(details, /details-table-quad/);
  assert.match(moduleCss, /\.details-table-scroll \{[^}]*overflow-x:\s*auto;/);
  assert.match(
    moduleCss,
    /\.details-table-months th:first-child \{[^}]*position:\s*sticky;/,
  );
  assert.match(moduleCss, /\.details-table-cards thead \{/);
  assert.doesNotMatch(moduleCss, /\.details-table thead \{|details-table-quad/);
});

test("詳細分析はカテゴリ・月別推移を常時表示し、メンバー別・数値表を折りたたみ、貯金額を月別推移の系列にする (ANA-017, AC-ANA-013-2, AC-ANA-015-1, AC-ANA-017-1〜3)", async () => {
  const details = await read(
    "src/modules/analytics/presentation/analytics-details.tsx",
  );
  const fold = await read(
    "src/modules/analytics/presentation/analytics-details-fold.tsx",
  );
  const chart = await read(
    "src/modules/analytics/presentation/analytics-monthly-trend-chart.tsx",
  );
  const layout = await read(
    "src/modules/analytics/domain/analytics-trend-chart.ts",
  );
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );
  const review = await read(
    "specs/reviews/2026-09-13-analytics-details-layout.md",
  );
  const requirements = await read("specs/01-product-requirements.md");
  const useCases = await read("specs/02-use-cases.md");

  assert.match(review, /状態: (承認済み|実装確認済み)/);
  assert.match(requirements, /^- `ANA-017`/m);
  assert.match(useCases, /^- `AC-ANA-017-3`/m);

  // 並びはカテゴリ → 月別推移 → メンバー別（既定展開）→ 数値表（既定で閉じる）
  const categoryAt = details.indexOf('data-details-section="category"');
  const trendAt = details.indexOf('data-details-section="trend"');
  const bandsAt = details.indexOf('id="analytics-details-amount-bands"');
  const membersAt = details.indexOf('id="analytics-details-members"');
  const monthsAt = details.indexOf('id="analytics-details-months"');
  assert.ok(categoryAt > 0 && categoryAt < trendAt, "カテゴリは月別推移より前");
  assert.ok(
    trendAt < bandsAt && bandsAt < membersAt && membersAt < monthsAt,
    "折りたたみは月別推移の後で、金額帯別 → メンバー別 → 数値表の順 (AC-ANA-017-2)",
  );
  assert.match(
    details,
    /<AnalyticsDetailsFold\s+defaultOpen\s+heading="金額帯別の支出"/,
  );
  assert.match(
    details,
    /<AnalyticsDetailsFold\s+defaultOpen\s+heading="メンバー別"/,
  );
  assert.match(details, /defaultOpen=\{false\}\s+heading="月別の正確な数値"/);
  // 金額帯の表示名は省略記号で切り詰めず、収まらないときだけ「〜」の後で折り返す (AC-ANA-018-2)
  assert.match(moduleCss, /\.amount-band-label \{[^}]*word-break:\s*keep-all;/);
  assert.doesNotMatch(moduleCss, /\.amount-band-label \{[^}]*text-overflow/);
  // 件数・金額・構成比は7行で列をそろえる。各行と行内の段落は一覧のgridをsubgridで共有する (AC-ANA-018-2)
  assert.match(
    moduleCss,
    /\.amount-band-list \{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) repeat\(3, auto\);/,
  );
  assert.match(
    moduleCss,
    /\.amount-band-row \{[^}]*grid-template-columns:\s*subgrid;/,
  );
  assert.match(
    moduleCss,
    /\.amount-band-head \{[^}]*grid-template-columns:\s*subgrid;/,
  );
  assert.doesNotMatch(details, /SavingsChart|scaleAnalyticsSavingsChart/);

  // 折りたたみはClient Componentのローカル状態で、h3内のボタンとhiddenで開閉し、URL・遷移を使わない
  assert.match(fold, /^"use client";/m);
  assert.match(fold, /aria-expanded=\{isOpen\}/);
  assert.match(fold, /aria-controls=\{bodyId\}/);
  assert.match(fold, /hidden=\{!isOpen\}/);
  assert.doesNotMatch(
    fold,
    /next\/link|next\/form|next\/navigation|href=|<details|localStorage/,
  );
  assert.match(moduleCss, /\.details-fold-toggle \{[^}]*min-height:\s*44px;/);
  assert.match(
    moduleCss,
    /\.details-fold-body\[hidden\] \{[^}]*display:\s*block;/,
  );

  // 月別推移は支出・収入・貯金額の3系列を同じ領域で切り替え、座標は純関数が返す
  assert.match(layout, /"expense" \| "income" \| "savings"/);
  assert.match(layout, /zeroY/);
  assert.match(chart, /"expense",\s*"income",\s*"savings"/);
  assert.match(chart, /savings: "貯金額"/);
  assert.match(chart, /期間末の累積収支/);
  assert.match(chart, /期間開始時を0円として計算/);
  assert.match(chart, /data-chart-bar=\{bar\.direction\}/);
  assert.doesNotMatch(chart, /Math\.(max|min|round)|\/ *max|reduce\(/);
  // 貯金額の棒は塗りのtokenで描く。ダークでは文字用の--accentと値が分かれる (review: 2026-09-14-dark-theme)
  assert.match(
    moduleCss,
    /i\[data-trend-bar="savings"\] \{[^}]*background:\s*var\(--accent-surface\);/,
  );
});

test("支出カテゴリの行は44px以上のリンクで履歴へ遷移する (ANA-019, AC-ANA-019-1〜AC-ANA-019-3)", async () => {
  const moduleCss = await read(
    "src/modules/analytics/presentation/analytics.module.css",
  );
  const chart = await read(
    "src/modules/analytics/presentation/analytics-category-chart.tsx",
  );
  const overview = await read(
    "src/modules/analytics/presentation/analytics-overview.tsx",
  );
  const details = await read(
    "src/modules/analytics/presentation/analytics-details.tsx",
  );
  const requirements = await read("specs/01-product-requirements.md");
  const specification = await read("specs/12-analytics-and-reporting.md");
  const useCases = await read("specs/02-use-cases.md");
  const review = await read(
    "specs/reviews/2026-12-19-analytics-category-history-link.md",
  );

  assert.match(requirements, /^- `ANA-019`/m);
  assert.match(specification, /^### 5\.6 支出カテゴリから履歴への遷移/m);
  for (const id of ["AC-ANA-019-1", "AC-ANA-019-2", "AC-ANA-019-3"]) {
    assert.match(useCases, new RegExp(`^- \\\`${id}\\\``, "m"));
    assert.match(review, new RegExp(id));
  }
  assert.match(review, /^状態: (承認済み|実装確認済み)$/m);

  // 行全体をタップ領域にし、高さ44px以上を確保する
  const link = moduleCss.match(/\.analytics-category-link\s*\{([^}]*)\}/s)?.[1];
  assert.ok(link, ".analytics-category-linkの規則が必要です");
  assert.match(link, /min-height:\s*44px;/);
  assert.match(chart, /analytics-category-link/);
  // 押せる行であることを、説明文・区切り線・accent色の印で示す。色はtokenだけを使う
  const affordanceReview = await read(
    "specs/reviews/2026-12-19-analytics-category-link-affordance.md",
  );
  assert.match(affordanceReview, /^状態: (承認済み|実装確認済み)$/m);
  assert.match(affordanceReview, /AC-ANA-019-2/);
  assert.match(
    moduleCss,
    /\.analytics-category-list\[data-category-links\] > li \{[^}]*border-top:\s*1px solid var\(--border\);/s,
  );
  const chevron = moduleCss.match(
    /\.analytics-category-chevron\s*\{([^}]*)\}/s,
  )?.[1];
  assert.ok(chevron, ".analytics-category-chevronの規則が必要です");
  assert.match(chevron, /color:\s*var\(--accent\);/);
  const hint = moduleCss.match(/\.analytics-chart-hint\s*\{([^}]*)\}/s)?.[1];
  assert.ok(hint, ".analytics-chart-hintの規則が必要です");
  assert.match(hint, /color:\s*var\(--muted\);/);
  assert.match(overview, /hint: "タップで履歴を表示"/);
  assert.doesNotMatch(details, /hint=/);
  // URLは分析moduleの純関数で組み立て、概要分析だけが渡す
  assert.match(overview, /createAnalyticsCategoryHistoryUrl/);
  assert.doesNotMatch(details, /createAnalyticsCategoryHistoryUrl|href:/);
});
