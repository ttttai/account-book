# 脆弱性の自動検知

本書は、GitHubの機能で脆弱性とsecretの混入を自動検知する構成と、検知後の対応を説明する。要件の正本は[`specs/11-production-infrastructure.md`](../../specs/11-production-infrastructure.md)の`INF-027`〜`INF-029`である。

## 構成

| 機能                        | 検知するもの                                   | 管理場所                       |
| --------------------------- | ---------------------------------------------- | ------------------------------ |
| Dependabot alerts           | 依存packageの既知の脆弱性                      | リポジトリ設定（Git管理外）    |
| Dependabot security updates | 上記を解消するversionへ上げるPRの自動作成      | リポジトリ設定（Git管理外）    |
| secret scanning             | commit済みのAPI key、tokenなどのsecret         | リポジトリ設定（Git管理外）    |
| push protection             | secretを含むpushをpushの時点で拒否する         | リポジトリ設定（Git管理外）    |
| CodeQL                      | 自分のコードとworkflow定義の脆弱性（静的解析） | `.github/workflows/codeql.yml` |

- 脆弱性が無い場合の定期的なversion更新（`.github/dependabot.yml`）は導入していない。Dependabotが作るPRは、既知の脆弱性を解消するものだけである。
- CodeQLは`main`へのpush、`main`向けのpull request、毎週月曜03:17（JST）に実行する。依存のinstallやbuildは行わない。

## 設定状態の確認

リポジトリのcheckout内で次を実行する。

Dependabot security updates、secret scanning、push protectionの状態を表示する。3つとも`enabled`であることを確認する。

```bash
gh api "repos/{owner}/{repo}" --jq '.security_and_analysis'
```

Dependabot alertsの状態を表示する。先頭行が`204`なら有効、`404`なら無効である。

```bash
gh api "repos/{owner}/{repo}/vulnerability-alerts" --include
```

無効になっていた場合は、GitHubのSettings → Advanced Securityで有効に戻す。

## 検知結果の確認

GitHubのSecurityタブで確認する。commandで件数を確認する場合は次を使う。

```bash
gh api "repos/{owner}/{repo}/dependabot/alerts?state=open" --jq 'length'
```

```bash
gh api "repos/{owner}/{repo}/code-scanning/alerts?state=open" --jq 'length'
```

```bash
gh api "repos/{owner}/{repo}/secret-scanning/alerts?state=open" --jq 'length'
```

## 検知後の対応

本リポジトリは公開されている。未修正の脆弱性の詳細（該当箇所、再現方法、検知されたsecretの値）を公開Issue、PR本文、commit messageへ書かない（`INF-029`）。

### Dependabotのalertと修正PR

1. alertの重要度と、該当packageが本番の依存か開発時だけの依存かを確認する。
2. Dependabotが修正PRを作成している場合、CIの結果と差分（`package.json`、`package-lock.json`）を確認する。
3. mergeは人間が手動で行う。auto-mergeは設定しない。
4. 修正versionが無い、または修正PRのCIが失敗する場合は、対応方針を決めるまでalertを開いたままにする。

### secret scanningのalert

1. 検知されたsecretを、発行元（Supabase、Google Cloud、LINEなど）で直ちに無効化して再発行する。Gitの履歴から消すだけでは対応にならない。
2. 再発行した値をSecret ManagerまたはGitHubのsecretへ登録し直す。許可Googleアカウントは[`allowed-google-emails.md`](allowed-google-emails.md)、その他は[`deployment.md`](deployment.md)の手順に従う。
3. 無効化を確認してからalertをrevoked扱いで閉じる。

push protectionがpushを拒否した場合は、該当commitからsecretを取り除いてpushし直す。拒否を回避する操作（bypass）は、検知が誤りだと確認できた場合に限る。

### CodeQLのalert

1. alertが示すデータの流れを確認し、実際に到達できるかを判断する。
2. 到達できる場合は、通常の開発手順（仕様 → テスト → 実装）で修正する。PRのタイトルと本文には、未修正の間は攻撃手順を書かない。
3. 誤検知、またはテストコードだけに該当する場合は、理由を選んでalertを却下する。

pull requestでは、変更によって新しく増えたalertがchecksに表示される。
