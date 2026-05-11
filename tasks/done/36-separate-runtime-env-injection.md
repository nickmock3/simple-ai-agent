# 環境変数読み込みをDIしやすい設定層へ分離する

- 要約: `process.env` / `NodeJS.ProcessEnv` を直接参照しているAIプロバイダー設定と周辺設定を、テストしやすいアプリ設定オブジェクトへ分離する。
- 理由: LLMプロバイダー生成やAPIハンドラーがNode環境変数型に依存しており、設定の注入単位が曖昧になっているため。
- 前提: APIキーは引き続きサーバー側だけで扱い、クライアントへ環境変数名やキー値を漏らさない。

## 実装方針

- `process.env` を読む処理を、`readAppEnv` / `readRuntimeEnv` のような薄い読み込み関数へ集約する。
- 読み込み後の値は、`NodeJS.ProcessEnv` ではなく責務別の設定型で扱う。
  - 例: `LlmProviderEnv` / `LlmProviderConfig`
  - 例: `AppEnv` / `RuntimeEnv`
- `modelProvider.ts` は `NodeJS.ProcessEnv` ではなく、LLMプロバイダーに必要な設定だけを受け取る。
- `modelProviderApi.ts` は `process.env` 直参照ではなく、注入されたLLM設定またはアプリ設定から利用可能モデルを判定する。
- `workspaceInstructions.ts` の `SIMPLE_AI_AGENT_MAX_AGENTS_MD_BYTES` 読み込みは、文字列のパース関数と呼び出し側の設定注入に分ける。
- 既存の環境変数名、既定値、エラーメッセージの意味は維持する。
- 大きなDIコンテナやフレームワークは導入せず、既存のvertical slice構成に沿った小さい分離に留める。

## 完了条件

- `modelProvider.ts` のプロバイダー生成・モデル選択ロジックが `NodeJS.ProcessEnv` に直接依存していない。
- `process.env` を読む箇所が、起動時またはAPIハンドラー生成時の設定読み込み境界に限定されている。
- DeepSeek、OpenAI、GeminiのAPIキー・base URL・既定プロバイダー/モデルの挙動が既存仕様と変わらない。
- APIキー未設定、未知プロバイダー、未知モデル、ツール非対応モデルのエラー挙動が維持されている。
- 利用可能モデル一覧のレスポンスにAPIキー値や不要な環境変数名が含まれない。
- `SIMPLE_AI_AGENT_MAX_AGENTS_MD_BYTES` の既定値、不正値フォールバック、正の整数指定がテストされている。
- Vitestで、設定読み込み、LLMプロバイダー生成、利用可能モデル一覧、既定モデル選択を確認する。
- 仕様書に環境変数読み込み境界の説明が必要であれば、`specs/simple-ai-agent-mvp.md` も更新する。
