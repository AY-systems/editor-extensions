# パッケージのバージョン管理

## 初期設定

1. GitHubのActions設定で `Allow GitHub Actions to create and approve pull requests` を有効にします。
2. 更新PRの手動CIがPRの最新SHAに記録され、ブランチ保護の必須チェックを満たすことを確認します。
3. タグ保護ルールがある場合は、GitHubトークンによる対象タグの作成を許可します。
4. npmjs.comの公開対象4パッケージそれぞれにTrusted Publisherを登録します。プロバイダーはGitHub Actions、組織は`AY-systems`、リポジトリは`editor-extensions`、ワークフローファイル名は`release.yml`です。npm上にまだ存在しないパッケージには登録できないため、初回公開は権限を持つ担当者がnpmの手順で行い、登録後の更新を自動公開します。

## 日常運用

1. 利用者向け変更のPRで `vp run changeset` を実行し、変更した対象パッケージ、patch／minor／major、日本語の変更概要を記録します。fixed設定により4パッケージが同時に更新されます。
2. ドキュメントのみ、テストのみ、対象外パッケージのみの変更ではChangesetを省略できます。必要なChangesetの有無はレビューで確認します。導入だけのChangesetは作成しません。
3. 開発PRをmasterへマージし、自動生成された更新PRのversion、CHANGELOG、lockfileを確認します。本文に英語が含まれる場合は日本語へ編集します。
4. Actions画面から `test.yml` を更新PRブランチに対して手動実行します。GitHubトークンで作られたPRでは通常のPRワークフローが自動起動しないため、この操作が必要です。
5. 最新SHAの必須チェックが成功してから更新PRをSquash and mergeします。他のマージ方法は使用しません。追加コミットが入った場合はCIを再実行します。
6. 対象SHAの `version.yml` とリモートの共通タグ `vX.Y.Z` を確認します。タグ後に `release.yml` がタグとversionを検証し、テスト・ビルド、npm公開、GitHub Release作成を行います。Actionsの結果、npm上の4パッケージのversionとprovenance、GitHub Releaseを確認します。
7. 失敗・キャンセル時は原因を解消し、`release.yml` をworkflow_dispatchで実行してタグ名を入力します。タグ作成ジョブの再実行でも同じSHAのタグならworkflow_dispatchを再送します。既公開versionはChangesetsがスキップし、既存GitHub Releaseは作成しません。

GITHUB_TOKENによるタグpushでは別ワークフローが自動起動しないため、タグジョブから`gh workflow run release.yml --ref master`で起動します。`--ref master`でdefault branch上のworkflow定義を指定するため、起動前にrelease.ymlをmasterへマージしておきます。
