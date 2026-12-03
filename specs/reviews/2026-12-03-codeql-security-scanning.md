# 脆弱性の自動検知（Dependabot、secret scanning、CodeQL）を追加する

状態: 承認済み
レビュー日: 2026-12-03
ブランチ: ci/codeql-security-scanning
対象仕様: `specs/11-production-infrastructure.md`
関連ID: `INF-027`〜`INF-029`（追加）、`AC-INF-001-34`〜`AC-INF-001-35`（追加）、`NFR-MNT-009`、`NFR-SEC-004`

## 指摘

- リポジトリは公開されているが、Dependabot alerts、Dependabot security updates、secret scanning、push protectionがすべて無効で、code scanningのworkflowも無い。依存の既知脆弱性は、人が気付いて手動で更新するまで残る。
- 公開リポジトリへsecretを誤ってpushした場合、pushの時点で止める仕組みが無い（`NFR-SEC-004`）。
- `NFR-MNT-009`はCIの`GITHUB_TOKEN`を読み取り最小限と定める。CodeQLは結果のuploadに`security-events: write`を必要とするため、既存の`ci.yml`へ追加すると、品質検証のjobまで書き込み権限の範囲に入るおそれがある。
- リポジトリ設定はGit管理外であり、誰がいつ有効にしたか、無効に戻っていないかを仕様と運用資料から追えない。
- 検知結果には未修正の脆弱性の詳細が含まれる。公開Issueへ転記すると攻撃の手がかりを公開してしまう。

## 対応

- `INF-027`: 4つのリポジトリ設定を有効にし、状態確認のcommandをrunbook `docs/operations/security-scanning.md`へ記録する。定期的なversion更新（`.github/dependabot.yml`）とprivate vulnerability reportingは、利用者の判断により追加しない。
- `INF-028`: CodeQLを専用workflow `codeql.yml`へ分離する。既定権限は`contents: read`、書き込みは解析jobの`security-events: write`だけとし、secretとGCPの資格情報を参照しない。対象は`javascript-typescript`と`actions`で、`build-mode: none`により依存のinstallとbuildを行わない。
- `INF-029`: 検知後の対応手順をrunbookへ記録し、未修正の脆弱性の詳細を公開の場へ書かないことを明記する。
- `AC-INF-001-34`、`AC-INF-001-35`を追加し、`tests/architecture/security-scanning.test.mjs`で構造を検証する。

## 安全性確認

- `codeql.yml`は`pull_request`で起動し、`pull_request_target`を使わない。forkからのPRへ書き込み権限とsecretを渡さない。
- 書き込み権限は`security-events`に限る。`contents: write`、`id-token: write`を持たず、本番への認証経路（Workload Identity Federation）へ到達できない。
- `build-mode: none`のため、PRが変更した`package.json`のscriptやbuild処理をCodeQLのjobで実行しない。
- 外部Actionは完全なcommit SHAへ固定する。`github/codeql-action`は`v4.39.5`のcommitを使う。
- Dependabotが作るPRも人間が差分を確認して手動でmergeする。auto-mergeは設定しない。

## 実装可能性確認

- 公開リポジトリでは、対象の機能はすべて追加費用なしで利用できる。
- リポジトリ設定はGitHubのAPIで有効化と状態確認ができる。
- CodeQLの`javascript-typescript`と`actions`はbuildを必要としない。既存の`ci.yml`と`deploy-production.yml`は変更しない。

## MVP範囲確認

- 追加するのは検知と通知までである。required checkへの追加、alertの自動却下、依存の自動mergeは行わない。
- `src/**`、migration、Terraform、`package.json`とlockfileは変更しない。

## 判定

承認。実装前に`tests/architecture/security-scanning.test.mjs`を作成し、workflowとrunbookが無い状態で失敗することを確認する。画面の変更は無いため、375pxと1280pxの実画面確認は対象外とする。

## 実装確認

- リポジトリ設定（`INF-027`）: 2026-12-03にDependabot alerts、Dependabot security updates、secret scanning、push protectionを有効化し、APIの応答で4つとも有効であることを確認した。
- `tests/architecture/security-scanning.test.mjs`: workflowとrunbookが無い状態で2件とも失敗し、追加後に2件とも成功することを確認した。
- `npm run test:architecture`: 257件すべて成功。
- `npm run lint`、`npm run format:check`: 成功。
- `codeql.yml`はYAMLとして解釈でき、権限、対象言語、Actionの参照が仕様どおりである。
- `src/**`と依存を変更していないため、型検査、単体test、本番build、E2EはローカルではなくPRのCIで確認する。画面の変更は無い。
