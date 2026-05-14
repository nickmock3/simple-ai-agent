# LLMプロバイダーのモデル候補を追加する

- 要約: 既存のOpenAI、Anthropic、Gemini、DeepSeekのLLMプロバイダープラグインに、追加モデル候補を登録し、設定ページとチャットのモデル選択から利用できるようにする。
- 理由: 最新世代のモデルや高速モデルを、既存のprovider/model選択の安全な境界内で使えるようにするため。
- 前提: 既存の`LlmProviderPlugin`、`LlmSecretStore`、`/api/llm/providers`、チャット送信時の`modelSelection`、設定ページとチャットペインのモデル選択UIの設計を維持する。APIキーはサーバー側だけで扱い、クライアントへ返さない。

## 追加するモデル

- OpenAI
  - `gpt-5.5`
- Anthropic
  - `claude-opus-4-7`
  - `claude-haiku-4-5`
- Gemini
  - `gemini-3.1-pro`
  - `gemini-3.1-flash`
- DeepSeek
  - `deepseek-v4-flash`

`claude-haiku-4-*`系は、実装時点で`@ai-sdk/anthropic`が扱えるモデルIDとして`claude-haiku-4-5`を採用する。実装時点のAI SDK providerが要求する正式なモデルIDと異なる場合は、先に`specs/simple-ai-agent-mvp.md`とこのタスクを更新してから実装する。

## 実装方針

1. 既存のOpenAI、Anthropic、Gemini、DeepSeekプロバイダー実装とテストを確認する。
2. 先に各providerの許可済みモデル一覧、`/api/llm/providers`レスポンス、未知model拒否に関するVitestを追加する。
3. 各`LlmProviderPlugin.models`へ追加モデルを登録する。
4. 各モデルの`displayName`と`supportsTools`を既存モデルと同じUI/API契約で返す。
5. 追加モデル選択時もAPIキー未設定、未知provider、未知model、ツール非対応モデルのエラー挙動が既存providerと同じであることを確認する。
6. `runAgentLoop`にはprovider固有またはmodel固有の分岐を追加しない。

## 完了条件

- `/api/llm/providers`が追加モデルを各providerの許可済みモデルとして返す。
- 設定ページとチャットペインのモデル選択UIで、APIキー設定済みproviderの追加モデルを選択できる。
- APIキー未設定providerの追加モデルは選択不可になり、既存と同じ形式で理由が表示される。
- `POST /api/agent/chat`が追加モデルの`modelSelection`を受け付け、対応するAI SDK providerへモデルIDを渡せる。
- 未知modelは引き続きサーバー側で拒否される。
- APIキー、base URL、provider固有オプションは会話履歴やクライアント応答に保存・表示されない。
- `runAgentLoop`にprovider/model固有の分岐が追加されていない。
- 関連するVitestが成功する。
- `bun run test`が成功する。
