# Secret Managerの無効化済み旧versionを破棄する手順を追加する

状態: 実装確認済み
レビュー日: 2026-12-05
ブランチ: fix/secret-manager-old-versions
対象仕様: `specs/11-production-infrastructure.md`
関連ID: `INF-031`（追加）、`AC-INF-001-37`（追加）、`INF-007`、`INF-018`、`INF-019`

## 指摘

- 本番のSecret Managerは、2026-12-05時点で4つのsecretにそれぞれ有効なversion 2と無効化済みのversion 1があり、合計8 versionを保存している。無料枠は合計6 versionで、超過した2 version分の保存料が毎日発生している。
- Secret Managerは、有効・無効を問わず破棄していないversionを課金対象にする。rotation手順は「旧versionを無効化する。即時削除はしない」で終わっており、無効化したversionをいつ破棄するかを定めていない。
- このままrotationを重ねると、無効化済みversionが増え続ける。

## 対応

- `INF-031`を追加する。無効化から7日以上経過し、Cloud Runが新versionだけを参照していることを確認してから、旧versionを破棄する。
- `docs/operations/allowed-google-emails.md`へ手順6として、参照中のversionの確認、破棄、破棄後の状態確認のcommandを追加する。
- `infra/terraform/README.md`、`docs/operations/deployment.md`、`docs/operations/line-weekly-report.md`のrotation手順から、破棄の手順を参照する。
- `AC-INF-001-37`を追加し、`tests/architecture/allowed-google-emails-rotation.test.mjs`で運用資料の記載を検証する。
- 既存の無効化済みversion（4件）の破棄は、本変更のmergeとは独立に、人がPR本文のcommandで実行する。

## 安全性確認

- 破棄は取り消せない。手順は、無効化からの待機期間（7日以上）と、Cloud Runが参照しているversion番号の確認を破棄の前提にする。
- 2026-12-05時点で、Cloud Run serviceの4つのsecret環境変数はすべてversion 2を参照し、trafficは最新revisionへ100%向いている。version 1は2026-09-06〜09-07から無効のままである。
- 破棄済みのversionへは戻せない。戻す必要が生じた場合は、同じ内容を新versionとして追加し直すことを手順書へ明記する。
- 手順と確認のcommandはsecretの値を表示しない。PR、Issue、logへ値を書かない。
- 破棄は人が対象を確認して実行する。Terraform（`version_destroy_ttl`など）やscriptによる自動化は行わない。意図しないversionの破棄を避けるためである。

## 実装可能性確認

- `gcloud secrets versions destroy`は、無効化済みのversionへそのまま実行できる。必要な権限は既存の運用者が持つSecret Manager Adminに含まれる。
- 変更は運用資料、仕様、architecture testだけで、Terraformとscriptを変更しない。

## MVP範囲確認

- 追加するのは破棄の手順と、その記載を検証するtestまでである。`scripts/rotate-allowed-google-emails.sh`の出力、secretの構成、replicationは変更しない。
- Artifact Registryのcleanup policyは対象外とし、`review: 2026-12-05-artifact-registry-cleanup`で扱う。

## 判定

承認。`tests/architecture/allowed-google-emails-rotation.test.mjs`へ破棄手順のassertionを追加する。画面の変更は無いため、375pxと1280pxの実画面確認は対象外とする。

## 実装確認

- `node --test tests/architecture/*.test.mjs`: 257件すべて成功。
- 変更ファイルの`prettier`と`biome lint`: 指摘なし。
- `src/**`、Terraform、依存を変更していないため、型検査、単体test、本番build、E2EはローカルではなくPRのCIで確認する。画面の変更は無い。
- 本番のsecret versionは破棄していない。既存4件の破棄と、破棄後のversion数の確認は人が行う。
