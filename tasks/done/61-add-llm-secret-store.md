# LLM APIキーをOS資格情報ストアへ保存する内部境界を追加する

- 要約: LLM APIキーをmacOS Keychain / Windows Credential Managerで保存・取得・削除できるサーバー側境界を追加する。
- 理由: 非エンジニアでも設定ページからAPIキーを登録できるようにしつつ、APIキーを`localStorage`、ワークスペース、平文JSON、会話履歴へ保存しないため。
- 前提: APIキーは引き続きクライアントへ返さない。環境変数で指定されたAPIキーはOS資格情報ストアより優先する。Linuxは対象外。

## 実装方針

- `LlmSecretStore`境界を追加し、LLMプロバイダー生成・利用可能モデル判定から直接OS固有処理へ依存しないようにする。
- 対象providerは既存の`openai`、`deepseek`、`gemini`に限定する。
- APIキー解決の優先順位は、環境変数、OS資格情報ストア、未設定の順にする。
- macOSではKeychain、WindowsではCredential Managerを使う。
- Linuxや未対応OSでは、保存・削除APIは明確な未対応エラーを返す。環境変数からの利用は維持してよい。
- providerごとの保存名はアプリ固有の固定service/account名にし、ワークスペースパスやユーザー入力を含めない。
- APIキー本文はログ、レスポンス、会話履歴、チャットイベント、`.data`、ワークスペース内ファイルへ出さない。

## API

- `GET /api/llm/secrets`
  - providerごとの設定状態を返す。
  - APIキー本文は返さない。
  - 環境変数由来、OS資格情報ストア由来、未設定を区別できるようにする。
- `PUT /api/llm/secrets/:providerId`
  - APIキーをOS資格情報ストアへ保存する。
  - provider IDとAPIキー入力値をZodで検証する。
  - 保存後はステータスだけを返す。
  - 環境変数由来で設定済みのproviderは上書き不可にする。
- `DELETE /api/llm/secrets/:providerId`
  - OS資格情報ストア上のAPIキーを削除する。
  - 環境変数由来のAPIキーは削除不可にする。

## テスト

- 実装前に、シークレットストア境界とAPIハンドラーのVitestを追加する。
- 環境変数がOS資格情報ストアより優先されることを確認する。
- OS資格情報ストア由来のAPIキーで`/api/llm/providers`の利用可能判定が有効になることを確認する。
- APIレスポンスにAPIキー本文が含まれないことを確認する。
- 未知provider、空のAPIキー、未対応OS、環境変数由来キーの上書き・削除不可を確認する。
- 実OSのKeychain / Credential Managerへ依存しないよう、テストではOS資格情報ストアアダプターを差し替える。

## 完了条件

- LLM APIキー保存・取得・削除のサーバー側境界がある。
- macOSとWindows向けのOS資格情報ストアアダプターがある。
- 未対応OSの挙動が明確に定義されている。
- 既存の環境変数設定が引き続き動作し、OS資格情報ストアより優先される。
- `/api/llm/providers`が環境変数またはOS資格情報ストアのどちらでも設定済み判定できる。
- APIキー本文がクライアント応答、ログ、会話履歴、`.data`、ワークスペース内ファイルへ保存・表示されない。
- `bun run test`が成功する。
- 仕様書と実装が矛盾していない。
