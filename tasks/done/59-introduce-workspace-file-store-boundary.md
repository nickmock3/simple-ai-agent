# WorkspaceFileStore境界を導入する

- 要約: ローカルファイル操作を`WorkspaceFileStore`境界に集約し、feature層が`node:fs`やOS絶対パスへ直接依存しすぎない構成にする。
- 理由: 将来SQLiteやCloudflare D1などで仮想ファイルシステムを構築する可能性があるため、アプリのファイル操作をローカルFS固有の実装から分離する。
- 前提: このタスクでは外部挙動を変えない。SQLite/D1実装は作らず、既存のローカルワークスペース実装を`LocalWorkspaceFileStore`として維持する。検索系の`rg`/glob/grep/searchは別タスクで扱う。

## 実装方針

- 既存のファイル操作箇所を確認し、読み書き、ツリー取得、作成、削除、rename、テンプレート適用、AI編集案、ワークスペース文脈読み込みの依存関係を整理する。
- `WorkspaceFileStore`または同等のportを定義し、少なくとも以下の操作を表現できるようにする。
  - ファイルツリー取得
  - テキストファイル読み込み
  - テキストファイル保存
  - ファイル作成
  - ディレクトリ作成
  - 削除
  - rename
  - 存在確認または衝突確認
- `LocalWorkspaceFileStore`を実装し、既存の`node:fs`、OS絶対パス、`realpath`、symlink脱出検証はこの実装側に閉じ込める。
- workspace相対パスの正規化、`..`拒否、絶対パス拒否、hidden segment判定、バイナリ判定、サイズ/行数上限など、ストレージ種別をまたいで使うルールは純粋関数または共有サービスとして整理する。
- feature層のAPI handlerやサービスは、直接`node:fs/promises`をimportせず、`WorkspaceFileStore`を注入して使う形に寄せる。
- 既存のHTTP API、UI、エージェント挙動、エラー文言は必要以上に変更しない。
- テストでは、ローカルFS固有の安全性を確認する実FSテストを残しつつ、handlerやサービスの分岐はstore注入で検証しやすくする。
- 実装に合わせて`specs/simple-ai-agent-mvp.md`へ、ローカルFS実装をファイルストア境界越しに扱う方針を追記する。

## 完了条件

- ファイル読み込み、保存、ツリー取得、作成、削除、rename、テンプレート適用、AI編集案Applyが既存どおり動作する。
- feature層の主要なファイル操作コードが`WorkspaceFileStore`経由になっている。
- ローカルFS固有の`realpath`、symlink検証、OS絶対パス処理が`LocalWorkspaceFileStore`またはその近い境界に閉じ込められている。
- workspace相対パス検証、hidden segment拒否、ワークスペース外アクセス拒否、バイナリ拒否、サイズ上限の既存安全性が維持されている。
- SQLite/D1などの仮想ファイルストア実装を後から追加できる型境界になっているが、このタスクでは実装しない。
- `rg`/glob/grep/searchの検索実装はこのタスクの主対象にしない。
- `specs/simple-ai-agent-mvp.md`が新しいファイルストア境界と矛盾しない。
- 関連するVitestが追加・更新され、`bun run test`が成功する。
