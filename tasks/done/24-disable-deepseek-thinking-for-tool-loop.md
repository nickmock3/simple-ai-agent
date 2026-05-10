# DeepSeekツールループでthinking modeを無効化する

- 要約: DeepSeek V4 Proでツール呼び出し後の2回目以降のAPI呼び出しが`reasoning_content`不足で400にならないようにする。
- 理由: DeepSeekのthinking modeでは、ツール呼び出しを含むターンの`reasoning_content`を後続リクエストへ戻す必要があるが、現在のOpenAI互換AI SDK経由ではそのDeepSeek固有フィールドを維持できないため。
- 前提: Vercel AI SDKの`streamText`、OpenAI互換provider境界、承認制編集、ツール活動表示は維持する。

## 完了条件

- DeepSeek Chat Completionsリクエストでthinking modeが無効化される。
- DeepSeek固有の互換処理は`ModelProvider`境界に閉じ込める。
- ツール呼び出し後のマルチステップ実行に影響する回帰テストが追加・更新される。
- 既存のOpenAI provider実装には影響しない。
