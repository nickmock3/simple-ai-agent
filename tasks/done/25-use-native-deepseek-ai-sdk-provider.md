# DeepSeek公式AI SDK providerへ切り替える

- 要約: DeepSeek呼び出しを`@ai-sdk/openai`のOpenAI互換設定から`@ai-sdk/deepseek`へ切り替える。
- 理由: DeepSeek V4のthinking modeとツール呼び出しには`reasoning_content`の扱いが必要で、DeepSeek専用providerを使う方がAI SDKの設計に沿うため。
- 前提: 既存の`ModelProvider`境界、`runAgentLoop`、ツール活動表示、編集承認制は維持する。

## 完了条件

- `@ai-sdk/deepseek`が依存関係に追加される。
- `createDeepSeekModelProvider`がDeepSeek専用providerを使う。
- OpenAI互換provider向けのDeepSeek専用fetch書き換えが不要なら削除される。
- 仕様書のAIプロバイダー記述が実装と一致する。
- 関連するモデルプロバイダーテストが更新される。
