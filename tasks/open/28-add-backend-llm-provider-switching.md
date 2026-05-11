# バックエンドでLLMプロバイダー切り替えを可能にする

- 要約: OpenAI、DeepSeek、Geminiをサーバー側で切り替えられるLLMプロバイダープラグイン境界を追加する。
- 前提: APIキーはサーバー環境変数からのみ読み取り、クライアントへ渡さない。`runAgentLoop`、AIツール、編集承認制、会話履歴の基本構造は維持する。
- 対象モデル:
  - DeepSeek: `deepseek-v4-pro`
  - OpenAI: `gpt-5.4-mini`
  - Gemini: `gemini-3.1-flash-lite`

## 実装方針

- `LlmProviderPlugin`または同等の型を追加し、OpenAI、DeepSeek、Geminiを登録制にする。
- Vercel AI SDK provider packageは、各プラグイン内で扱う。
- `@ai-sdk/google`を依存関係に追加する。
- `SIMPLE_AI_AGENT_DEFAULT_PROVIDER`と`SIMPLE_AI_AGENT_DEFAULT_MODEL`で既定のprovider/modelを選択できるようにする。
- チャットAPIのリクエストbodyに任意の`modelSelection`を追加する。
- `modelSelection`未指定時はサーバー側の既定選択を使う。
- provider/model/APIキーの検証はサーバー側で行う。
- `runAgentLoop`にはprovider固有の分岐を入れない。
- モデルIDが実装時点のAI SDK providerで要求される正式IDと異なる場合は、仕様とこのタスクを更新してから実装する。

## 完了条件

- `deepseek`、`openai`、`gemini`のLLMプロバイダープラグインが登録されている。
- `deepseek-v4-pro`、`gpt-5.4-mini`、`gemini-3.1-flash-lite`が許可済みモデルとして定義されている。
- `SIMPLE_AI_AGENT_DEFAULT_PROVIDER`と`SIMPLE_AI_AGENT_DEFAULT_MODEL`で既定選択を変更できる。
- 未指定時は`deepseek` / `deepseek-v4-pro`が選ばれる。
- `POST /api/agent/chat`で`modelSelection.providerId`と`modelSelection.modelId`を受け取れる。
- 未知のprovider、未知のmodel、APIキー不足は明確なエラーになる。
- ツール実行を伴うエージェントでは、ツール非対応モデルを選べない。
- APIキー、base URL、provider固有オプションは会話履歴やクライアント応答に保存・表示されない。
- `runAgentLoop`はprovider固有分岐を持たない。
- 関連するVitestが追加・更新されている。
- `specs/simple-ai-agent-mvp.md`のAIプロバイダー・環境変数記述と実装が一致している。
