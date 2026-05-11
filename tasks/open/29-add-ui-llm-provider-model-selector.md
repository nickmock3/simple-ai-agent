# UIでLLMプロバイダーとモデルを切り替えられるようにする

- 要約: チャットUIからOpenAI、DeepSeek、Geminiの許可済みモデルを選択し、次のAI送信に反映できるようにする。
- 前提: バックエンド側のLLMプロバイダー切り替えは`28-add-backend-llm-provider-switching.md`で実装済みとする。APIキーはUIに入力・表示しない。

## 実装方針

- サーバーから選択可能なprovider/model一覧を取得するAPIを追加または利用する。
- チャットペインにprovider/modelセレクタを追加する。
- UIから送信するのは`providerId`と`modelId`だけにする。
- 選択変更は実行中の応答には影響させず、次の送信から反映する。
- APIキー未設定などで利用できないprovider/modelは選択不可にし、理由を簡潔に表示する。
- 必要に応じて、assistantメッセージのメタデータに使用した`providerId`と`modelId`を保存・表示できるようにする。

## 完了条件

- UIがサーバーから許可済みprovider/model一覧を取得できる。
- チャットペインで`deepseek` / `deepseek-v4-pro`、`openai` / `gpt-5.4-mini`、`gemini` / `gemini-3.1-flash-lite`を選択できる。
- APIキー不足などで利用不可の選択肢は選べない。
- チャット送信時に選択中の`providerId`と`modelId`が`POST /api/agent/chat`へ渡される。
- 選択変更は次の送信から反映される。
- APIキーやbase URLはUIに表示されない。
- 関連するReact/Vitestテストが追加・更新されている。
- 必要に応じてPlaywrightのチャット送信シナリオが更新されている。
- `specs/simple-ai-agent-mvp.md`のUI・AIプロバイダー記述と実装が一致している。
