import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../../", import.meta.url);

function read(path) {
  return readFile(new URL(path, root), "utf8");
}

// AC-INF-001-34: CodeQLは専用workflowで、最小権限・SHA固定・buildなしで実行する
test("CodeQL workflowは最小権限とSHA固定でcode scanningを実行する", async () => {
  const workflow = await read(".github/workflows/codeql.yml");

  // mainへのpush、main向けPR、週次schedule、手動で実行する
  assert.match(workflow, /push:\s*\n\s+branches:\s*\n\s+- main/);
  assert.match(workflow, /pull_request:\s*\n\s+branches:\s*\n\s+- main/);
  assert.match(workflow, /schedule:\s*\n(?:\s+#.*\n)*\s+- cron: "[^"]+"/);
  assert.match(workflow, /workflow_dispatch:/);
  // forkのPRへ書き込み権限とsecretを渡すtriggerは使わない
  assert.doesNotMatch(workflow, /pull_request_target/);

  // 対象はアプリのコードとworkflow定義で、buildせずに解析する
  assert.match(workflow, /- javascript-typescript/);
  assert.match(workflow, /- actions/);
  assert.match(workflow, /build-mode:\s+none/);
  assert.doesNotMatch(workflow, /npm (?:ci|install|run)/);

  // 既定は読み取りだけで、書き込みは結果uploadのsecurity-eventsに限る
  assert.match(workflow, /^permissions:\s*\n\s+contents:\s+read\s*$/m);
  const writeScopes = [...workflow.matchAll(/^\s+([a-z-]+):\s+write\s*$/gm)];
  assert.deepEqual(
    writeScopes.map((match) => match[1]),
    ["security-events"],
  );

  // secretとGCP資格情報を参照しない
  assert.doesNotMatch(workflow, /\$\{\{\s*secrets\./);
  assert.doesNotMatch(workflow, /google-github-actions/);
  assert.match(workflow, /persist-credentials:\s+false/);

  // 外部Actionは完全なcommit SHAへ固定する(NFR-MNT-009)
  const actionReferences = [
    ...workflow.matchAll(/uses:\s+([^\s@]+)@([^\s]+)/g),
  ];
  assert.equal(actionReferences.length, 3);
  for (const [, , reference] of actionReferences) {
    assert.match(reference, /^[0-9a-f]{40}$/);
  }
  assert.match(workflow, /github\/codeql-action\/init@/);
  assert.match(workflow, /github\/codeql-action\/analyze@/);
});

// AC-INF-001-35: Git管理外のリポジトリ設定と検知後の対応をrunbookへ記録する
test("脆弱性自動検知のrunbookが設定・確認・対応手順を記載する", async () => {
  const runbook = await read("docs/operations/security-scanning.md");
  const readme = await read("README.md");

  for (const feature of [
    "Dependabot alerts",
    "Dependabot security updates",
    "secret scanning",
    "push protection",
    "CodeQL",
  ]) {
    assert.ok(runbook.includes(feature), `runbookに${feature}の記載が必要`);
  }

  // 設定状態は実行できるcommandで確認できる
  assert.match(runbook, /gh api "repos\/\{owner\}\/\{repo\}"/);
  assert.match(runbook, /vulnerability-alerts/);
  assert.match(runbook, /security_and_analysis/);

  // 検知内容の詳細を公開の場へ書かず、PRのmergeは人間が行う
  assert.match(runbook, /公開Issue/);
  assert.match(runbook, /手動/);

  assert.match(readme, /docs\/operations\/security-scanning\.md/);
});
