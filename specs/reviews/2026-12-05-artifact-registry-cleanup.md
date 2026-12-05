# Artifact Registryのcleanup policyを実削除にする

状態: 実装確認済み
レビュー日: 2026-12-05
ブランチ: fix/artifact-registry-cleanup
対象仕様: `specs/11-production-infrastructure.md`
関連ID: `INF-030`（追加）、`AC-INF-001-36`（追加）、`INF-005`、`INF-012`

## 指摘

- 本番のArtifact Registryは、2026-12-05時点で`web` imageが106 version、約2.9GBあり、無料枠（0.5GB）を超えた保存料が毎日発生している。2026-08-29の初回pushから1件も削除されていない。
- 既存の削除policyは`tag_state = "UNTAGGED"`かつ30日超だけを対象にする。production CDはすべてのimageへcommit SHAのtagを付けるため、106 version中104 versionがtag付きで、削除対象にならない。
- `cleanup_policy_dry_run = true`のままで、untaggedのimageも実際には削除されない。
- 1回のdeployで約28MB増え、現在の頻度では月に約1GBずつ増え続ける。
- 仕様は「dry-runを既定とし、実削除へ変更する前に対象を確認する」と定めるが、確認して切り替える変更が行われていない。

## 対応

- `INF-030`を追加する。削除policyを`tag_state = "ANY"`かつpushから30日超とし、直近10 versionを保持するpolicyは維持する。dry-runを解除する。
- 削除対象を確認した。2026-12-05時点で、直近10 versionに含まれず30日を超えたimageは106 version中96 versionである。保持される10 versionのうち最も古いものは2026-10-17のpushである。
- 仕様の「費用と復旧」、`infra/terraform/README.md`、`docs/operations/deployment.md`へ、rollbackに使えるimageの範囲を記載する。
- `AC-INF-001-36`を追加し、`tests/architecture/terraform-foundation.test.mjs`で構造を検証する。

## 安全性確認

- Artifact Registryは、保持policyと削除policyの両方に一致するversionを保持する。直近10 versionは経過日数にかかわらず残る。
- Cloud Runが配信中のrevisionは最新のdeployのimageであり、直近10 versionに含まれる。min instance 0でも、配信中のimageが削除されて起動できなくなることは無い。
- 古いimageへrollbackした場合、そのimageは直近10 versionから外れていると30日超で削除対象になる。rollbackは一時的な措置とし、修正を新しいimageとしてdeployし直すことを運用資料へ明記する。
- production CDは`docker build`と`docker push`で単一manifestのimageを作る。multi-platformのindexや子manifestは無く、保持件数が子manifestで消費されることは無い。
- 削除は取り消せない。削除されるのは再buildできるcontainer imageだけで、家計データ、secret、Terraform stateは含まれない。各imageはcommit SHAからbuildし直せる。
- 適用は人が`terraform plan`を確認して行う。エージェントは`terraform apply`と本番imageの削除を行わない。

## 実装可能性確認

- Google Provider v7.46.0の`google_artifact_registry_repository`は、`cleanup_policies`の`condition.tag_state = "ANY"`と`cleanup_policy_dry_run = false`を宣言できる。
- 変更は既存repositoryのin-place updateで、repositoryの再作成を伴わない。
- cleanupはArtifact Registryが非同期に実行するため、適用から削除までに1日程度かかる場合がある。

## MVP範囲確認

- 変更するのはcleanup policyの条件とdry-runの解除だけである。保持件数（10）と日数（30日）は既存の値を使う。
- `src/**`、migration、`infra/terraform/environments/**`、workflow、依存は変更しない。
- Secret Managerの旧versionの整理は対象外とし、別の変更で扱う。

## 判定

承認。実装前に`tests/architecture/terraform-foundation.test.mjs`のcleanup policyのassertionを新仕様へ更新し、Terraformが旧設定の状態で失敗することを確認する。画面の変更は無いため、375pxと1280pxの実画面確認は対象外とする。

## 実装確認

- `tests/architecture/terraform-foundation.test.mjs`: assertionを更新した時点（Terraformは旧設定）で対象testが失敗し、Terraformと運用資料の変更後に成功することを確認した。
- `node --test tests/architecture/*.test.mjs`: 257件すべて成功。
- `terraform fmt -check -recursive infra/terraform`、`bootstrap`の`terraform validate`: 成功。
- 変更ファイルの`prettier`と`biome lint`: 指摘なし。
- `src/**`と依存を変更していないため、型検査、単体test、本番build、E2EはローカルではなくPRのCIで確認する。画面の変更は無い。
- `terraform plan`と`apply`は実行していない。本番への反映と、削除後の保存量の確認は人が行う。
