# Vercel AI SDKベースのOpenAIプロバイダーとエージェントループを追加する

- 要約: Vercel AI SDKの型と`streamText`を使って、サーバー側のOpenAIプロバイダーとエージェントループを追加する。
- 理由: AIチャット、ストリーミング、ツール呼び出しを標準的なTypeScript型に乗せつつ、将来プロバイダーを差し替えられるようにするため。
- 次: `ModelProvider`境界、`AgentProfile`、`runAgentLoop`、`@ai-sdk/openai`実装、AI SDK `tool`定義、`streamText`ベースの実行処理を接続する。

## 完了条件

- `ai`と`@ai-sdk/openai`を使って実装されている。
- OpenAI API呼び出しはサーバー側でのみ実行される。
- `OPENAI_API_KEY`を環境変数から読む。
- OpenAI固有ロジックは`ModelProvider`の背後に分離されている。
- メッセージ、モデル、ツール、ストリームの型はVercel AI SDKの型に合わせている。
- エージェント実行は共通の`runAgentLoop`に集約され、内部で`streamText`を使う。
- メインエージェントの差分は`AgentProfile`のsystem prompt、利用可能ツール、生成パラメータで表現されている。
- 将来のサブエージェント追加時に、別のエージェントループ実装を作らず同じ`runAgentLoop`を使える構造になっている。
- 将来の`search-agent`用に、軽量LLM、検索向けsystem prompt、検索系ツールだけを持つ`AgentProfile`を追加できる構造になっている。
- Read、Glob、Grep、Search、EditはAI SDKの`tool`として定義されている。
- 各ツールの`inputSchema`はZodで定義されている。
- ツールの`execute`はローカルサービス層へ委譲している。
- `fullStream`からテキスト差分、ツール呼び出し、ツール結果、完了情報をUIへストリーミングできる。
