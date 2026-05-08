# VitestとPlaywrightを追加する

- 要約: プロジェクトにVitestとPlaywrightを設定する。
- 理由: MVPには単体/結合テストとブラウザレベルの検証が必要なため。
- 次: テスト設定を追加し、それぞれのテストランナーにスモークテストを1つずつ追加する。

## 完了条件

- `bun run test`でVitestが実行される。
- `bun run test:e2e`でPlaywrightが実行される。
- 少なくとも1つのVitestスモークテストが成功する。
- 少なくとも1つのPlaywrightスモークテストがアプリシェルを開ける。
