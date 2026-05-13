# WorkspaceSearchStore境界を導入する

- 要約: AIの`Glob`、`Grep`、`Search`などの検索系処理を`WorkspaceSearchStore`境界に集約し、ローカル`ripgrep`実装を差し替え可能にする。
- 理由: 将来SQLiteやCloudflare D1などの仮想ファイルシステムでSQL/FTSベースの検索を使えるようにするため、検索処理をローカル`rg`実行に固定しない構成へ整理する。
- 前提: `WorkspaceFileStore`境界導入後に進める。外部挙動は変えず、SQLite/D1検索実装はこのタスクでは作らない。

## 実装方針

- 既存の`ripgrepTools`、AI tool登録、検索結果の型、上限、snippet/ranking処理を確認する。
- `WorkspaceSearchStore`または同等のportを定義し、少なくとも以下の操作を表現できるようにする。
  - glob patternによるファイル/ディレクトリ探索
  - exact text grep
  - 自然言語寄りのsearch結果生成
- ローカル実装として`LocalWorkspaceSearchStore`を作り、既存の`ripgrep`実行、結果パース、検索結果上限10件、glob pattern handlingをそこへ寄せる。
- AI tool層は検索方法の詳細を知らず、`WorkspaceSearchStore`を注入して呼び出す形にする。
- `WorkspaceFileStore`と重なるパス正規化や安全検証は、重複実装せず共有できる境界を使う。
- ローカル`rg`実行は、SQLite/D1実装ではSQL/FTSなどへ置き換えられる前提で、`WorkspaceSearchStore`の内部実装詳細として閉じ込める。
- 既存のAI tool input/output schema、検索結果の表示、件数制限、エラー挙動は必要以上に変更しない。
- 実装に合わせて`specs/simple-ai-agent-mvp.md`へ、検索はローカル実装では`ripgrep`を使うが、検索ストア境界越しに扱う方針を追記する。

## 完了条件

- AI `Glob`、`Grep`、`Search`が既存どおり動作する。
- AI tool層の主要な検索処理が`WorkspaceSearchStore`経由になっている。
- ローカル`ripgrep`実行と結果パースが`LocalWorkspaceSearchStore`またはその近い境界に閉じ込められている。
- `Grep`と`Search`の最大10件制限、`Read`とは独立した検索結果整形、glob pattern handlingが維持されている。
- SQLite/D1などの検索実装を後から追加できる型境界になっているが、このタスクでは実装しない。
- `WorkspaceFileStore`境界と責務が混ざらず、ファイル読み書きと検索エンジンの差し替え単位が分かれている。
- `specs/simple-ai-agent-mvp.md`が新しい検索ストア境界と矛盾しない。
- 関連するVitestが追加・更新され、`bun run test`が成功する。
