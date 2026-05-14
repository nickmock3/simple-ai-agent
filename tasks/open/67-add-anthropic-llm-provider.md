# Anthropic LLMプロバイダーを追加する

- 要約: 既存のLLMプロバイダープラグイン境界にAnthropicを追加し、設定ページとチャットのモデル選択から利用できるようにする。
- 理由: OpenAI、DeepSeek、Geminiに加えてClaude系モデルを選択できるようにするため。
- 前提: 既存の`LlmProviderPlugin`、`LlmSecretStore`、`/api/llm/providers`、チャット送信時の`modelSelection`、設定ページのAPIキー管理UIの設計を維持する。APIキーはサーバー側だけで扱い、クライアントへ返さない。
- 仕様: `specs/simple-ai-agent-mvp.md`のLLMプロバイダー仕様に従う。

## 実装方針

1. 既存のOpenAI、DeepSeek、Geminiプロバイダー実装とテストを確認する。
2. 先にAnthropic provider/model/APIキー解決/APIレスポンスに関するVitestを追加する。
3. `@ai-sdk/anthropic`を依存関係に追加する。
4. `anthropic`のLLMプロバイダープラグインを追加する。
5. `ANTHROPIC_API_KEY`と`SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL`を設定読み込み境界に追加する。
6. `LlmSecretStore`、APIキー管理API、設定ページUIで`anthropic`を扱えるようにする。
7. チャット送信時の`modelSelection.providerId: "anthropic"`をサーバー側で検証し、Anthropicモデルを生成できるようにする。

## モデル

- provider ID: `anthropic`
- provider package: `@ai-sdk/anthropic`
- APIキー環境変数: `ANTHROPIC_API_KEY`
- base URL環境変数: `SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL`
- 初期モデル候補: `claude-sonnet-4-5`

モデルIDは実装時点の`@ai-sdk/anthropic`が受け付ける正式IDとして確認する。仕様と異なる場合は、仕様とこのタスクを更新してから実装する。

## 完了条件

- `@ai-sdk/anthropic`が依存関係に追加されている。
- `anthropic`のLLMプロバイダープラグインが登録されている。
- `/api/llm/providers`がAnthropic provider/modelを返す。
- `ANTHROPIC_API_KEY`またはOS資格情報ストア由来のAPIキーでAnthropicモデルが利用可能になる。
- APIキー未設定時はAnthropicモデルが選択不可になり、理由が表示される。
- 設定ページでAnthropic APIキーの設定状態を確認し、OS資格情報ストアへの保存・更新・削除ができる。
- 環境変数由来のAnthropic APIキーはUIから上書き・削除できない。
- `POST /api/agent/chat`が`modelSelection.providerId: "anthropic"`を受け付ける。
- 未知provider、未知model、APIキー不足、ツール非対応モデルのエラー挙動が既存providerと同じである。
- APIキー本文がクライアント応答、ログ、会話履歴、`.data`、`localStorage`、ワークスペース内ファイルへ保存・表示されない。
- `runAgentLoop`にAnthropic固有の分岐が追加されていない。
- 関連するVitestが成功している。
