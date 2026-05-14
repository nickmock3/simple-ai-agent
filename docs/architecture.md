# Architecture Notes for Derived Projects

このドキュメントは、このリポジトリを別のAIエージェント付きエディターへ派生させる開発者向けの設計メモです。理想形ではなく、現在の実装と仕様に沿って、変更しやすい境界と壊してはいけない制約をまとめます。

## 全体構成

アプリはローカルワークスペースを対象にした3ペインWebエディターです。

- UI: `src/app/App.tsx` がルートレイアウト、`src/routes/*.tsx` がTanStack Startのページルート、各feature配下のReactコンポーネントが画面機能を担当します。
- ワークスペース操作: `src/features/workspace/` がパス検証、ファイルストア、検索ストア、テンプレート、ワークスペース選択を担当します。
- エディター: `src/features/editor/` がCodeMirror表示、読み込み、保存APIを担当します。
- AIチャット: `src/features/ai-chat/` が会話API、履歴JSON、ツール活動表示、編集案Apply/Rejectを担当します。
- AIエージェント: `src/features/ai-agent/` がLLM provider、AgentProfile、AgentSkillPlugin、AgentToolPlugin、`runAgentLoop`、system prompt合成、APIキー解決を担当します。
- AI検索ツール入力: `src/features/ai-tools/ripgrepTools.ts` がRead/Glob/Grep/SearchのZod schemaとRead実装を持ちます。

データフローの中心は、クライアントが`/api/agent/chat`へチャット本文、ワークスペースルート、許可済みmodel selectionを送り、サーバー側で`runAgentLoop`がVercel AI SDKの`streamText`、選択済みprofile、選択済みtoolsを使う流れです。

```mermaid
flowchart TD
  User["User prompt in ChatPane"] --> ChatApi["/api/agent/chat\nagentChatApi.ts"]
  ChatApi --> History["conversationHistory.ts\nappend user message"]
  ChatApi --> Selection["resolveChatModelSelection\nmodelProvider.ts"]
  ChatApi --> Loop["runAgentLoop.ts"]
  Loop --> Prompt["composeAgentSystemPrompt\nfixed rules + AgentProfile + runtime/context + AGENTS.md"]
  Loop --> Tools["createAgentTools + selectProfileTools"]
  Tools --> ReadSearch["Read / Glob / Grep / Search"]
  Tools --> Proposals["Edit / Create / CreateDirectory\npending proposals only"]
  ReadSearch --> Stores["WorkspaceFileStore / WorkspaceSearchStore"]
  Proposals --> ChatApi
  ChatApi --> Pending["ChatPane shows diff proposal"]
  Pending --> Apply["User clicks Apply"]
  Apply --> ApplyApi["applyEditProposal\neditProposalService.ts"]
  ApplyApi --> FileStore["localWorkspaceFileStore writes after validation"]
```

## ワークスペースとファイルストア境界

ファイル操作の境界は`src/features/workspace/workspaceFileStore.ts`の`WorkspaceFileStore`です。現在の実装は`localWorkspaceFileStore`で、ローカルFS向けに以下をまとめています。

- `createContext(workspaceRoot)`で`resolveWorkspaceRoot`を通し、アクティブなワークスペースルートを実パスへ解決します。
- `readTextFile`、`saveTextFile`、`createFile`、`createDirectory`、`rename`、`delete`、`exists`、`getFileTree`、`getRecentTextFiles`を提供します。
- 書き込み系は`resolveWorkspaceFilePath`を通し、ワークスペース外への脱出と`.`から始まる隠しパスセグメントを拒否します。
- テキスト扱いできないファイルはNULLバイトで拒否します。
- ファイルツリーは既定で`.git`、`node_modules`、`dist`、`.data`などを除外し、呼び出し側から渡されたlimitを守ります。

パス検証の詳細は`src/features/workspace/workspaceFilePaths.ts`と`src/features/workspace/workspacePaths.ts`にあります。派生プロジェクトでクラウドストレージや仮想FSを使う場合も、feature層からは`WorkspaceFileContext`とワークスペース相対パスを渡す形を維持すると差し替えやすくなります。

## 検索ストア境界

検索操作の境界は`src/features/workspace/workspaceSearchStore.ts`の`WorkspaceSearchStore`です。現在の`localWorkspaceSearchStore`はローカル`rg`を使います。

- `glob`は`rg --files`の結果とディレクトリ列挙を合わせ、glob patternで絞り込みます。
- `grep`は`rg --line-number --color never --fixed-strings`を使い、必要に応じてpathやglobを渡します。
- `search`は自然文queryから最大5語の検索語を抽出し、`grep`結果を簡易スコアリングします。
- `Glob`、`Grep`、`Search`は最大10件まで返します。
- シンボリックリンクなどでワークスペース外へ出る結果は除外します。

AI toolのschemaは`src/features/ai-tools/ripgrepTools.ts`、エージェントへ渡すtool定義は`src/features/ai-agent/agentTools.ts`にあります。検索エンジンを置き換える場合は、AI toolの返却shapeと件数制限を変えずに`WorkspaceSearchStore`を差し替えるのが基本です。

## LLM providerとAPIキー管理

LLM provider境界は`src/features/ai-agent/modelProvider.ts`です。`LlmProviderPlugin`がprovider ID、表示名、環境変数名、model候補、`createModel(modelId)`を定義します。現在はDeepSeek、OpenAI、Gemini、Anthropicを扱います。

APIキー解決はサーバー側だけで行います。

- 環境変数とbase URLの読み込みは`src/features/ai-agent/runtimeEnv.ts`に集約されています。
- OSシークレットストアは`src/features/ai-agent/llmSecretStore.ts`です。macOS Keychain、Windows Credential Managerを使い、Linux保存はMVP対象外です。
- チャットAPIの`src/features/ai-chat/agentChatApi.ts`は、環境変数を優先し、次にOSシークレットストアからproviderごとのAPIキーを補完します。
- クライアントから送れるのはサーバーが許可した`providerId`/`modelId`です。任意のmodel文字列やAPIキー本文を信頼しません。

APIキー本文をクライアント、localStorage、会話履歴、ワークスペース内ファイルへ保存しません。派生プロジェクトでもREADME、サンプル、テンプレート、テストfixtureへ実APIキーを書かないでください。

## AgentProfileとsystem prompt優先順

AgentProfileは`src/features/ai-agent/agentProfiles.ts`で定義します。profileは`id`、`name`、既定`model`、`systemPrompt`、`activeTools`、`stopWhen`などを持ちます。

現在のprofile構成:

- `main-agent`: Read/Glob/Grep/Search/Edit/Create/CreateDirectory/UpdatePlan/SpawnSubAgentを使えるメインエージェント。
- `read-only-sub-agent`: Read/Glob/Grep/Searchだけを使う読み取り専用サブエージェント。
- `workspace-search-sub-agent`: Read/Glob/Grep/Searchだけを使う検索寄りサブエージェント。

`selectProfileTools`はprofileの`activeTools`だけをVercel AI SDKへ渡します。未知tool名はエラーにします。サブエージェントprofileは`SpawnSubAgent`を持たないため、サブエージェントからさらにサブエージェントを起動できません。

system promptは`src/features/ai-agent/workspaceInstructions.ts`の`composeAgentSystemPrompt`で次の優先順に合成されます。

1. アプリ固定の安全・操作ルール
2. AgentProfileのsystem prompt
3. 実行日時context
4. 有効化済みAgentSkillの追加指示
5. キャッシュ済みワークスペース構造context
6. ワークスペース直下`AGENTS.md`
7. 最近更新されたテキストファイルcontext

`AGENTS.md`はワークスペース固有の追加指示ですが、固定の安全ルールより低い優先度です。AGENTS.mdでは安全ルールやtool権限を緩和できません。ファイル境界、承認制編集、APIキー秘匿、tool件数制限、profileの`activeTools`はクライアント入力や`AGENTS.md`で上書きできません。

## AgentSkillPlugin

AgentSkillPluginは`src/features/ai-agent/agentSkills.ts`で定義されています。`AgentSkillPlugin`は`kind: "agent-skill"`、`id`、`displayName`、`createSkills(context)`を持ち、`createAgentSkillRegistry`で組み込みSkillと合成されます。`AgentSkillPluginContext`はMVPでは`workspaceRoot`だけを含み、ファイル読み書きserviceや外部通信serviceは渡しません。

派生プロジェクト固有の作業手順やドメイン知識を追加する場合は、信頼済みローカルコードでpluginを定義し、`runAgentLoop`へ`skillPlugins`として明示的に渡します。pluginが返すSkillは組み込みSkillと同じZod schemaで検証され、組み込みSkillや他pluginのSkill IDと衝突した場合はエラーになります。

plugin Skillは`ListSkills`と`UseSkill`から組み込みSkillと同じ一覧・有効化経路で扱われます。ただし、Skillはsystem promptへ合成する追加指示であり、AI toolの登録、tool権限追加、任意コード実行には使いません。`requiredTools`は権限拡張に使わず、実際にVercel AI SDKへ渡すtoolはAgentProfileの`activeTools`で選ばれたものだけです。`ListSkills`と`UseSkill`の返却値にはSkill本文全文を含めません。

## AgentToolPlugin

AgentToolPluginは`src/features/ai-agent/agentTools.ts`で定義されています。`AgentToolPlugin`は`kind: "agent-tool"`、`id`、`displayName`、`createTools(context)`を持ち、`composeAgentTools`でcore toolに追加されます。

core tool:

- `Read`: ワークスペース内テキストファイルを読む。
- `Glob`、`Grep`、`Search`: `WorkspaceSearchStore`経由で検索する。
- `Edit`: 既存ファイルへの単一置換の編集案を作る。直接書き込みません。
- `Create`: 新規テキストファイルの作成案を作る。直接書き込みません。
- `CreateDirectory`: 新規ディレクトリの作成案を作る。直接作成しません。
- `UpdatePlan`: 現在の応答中だけ表示する短命Planを更新します。
- `SpawnSubAgent`: メインエージェントだけが使う読み取り専用調査委譲です。

plugin toolはcore tool名と衝突できず、既に登録済みのtool名も再登録できません。追加toolを作る場合はAI SDKの`tool({ description, inputSchema, execute })`形式を使い、`execute`内でファイル操作を直接書き込みすぎず、サービス境界へ委譲してください。

## AI編集承認フロー

AI編集の実体は`src/features/ai-chat/editProposalService.ts`の`EditProposal`作成とApply/Rejectです。

1. エージェントが`Edit`、`Create`、`CreateDirectory` toolを呼びます。
2. toolの`execute`は`createEditProposalForWorkspace`、`createFileProposalForWorkspace`、`createDirectoryProposalForWorkspace`を呼び、pending proposalとdiffを返します。
3. `src/features/ai-chat/agentChatApi.ts`がtool resultを会話履歴へ保存し、クライアントへstreamします。
4. `src/features/ai-chat/ChatPane.tsx`がdiff、Apply、Rejectを表示します。
5. ユーザーがApplyした場合だけ`applyEditProposal`が呼ばれ、`localWorkspaceFileStore`経由でファイルを書き込みます。
6. Rejectは`rejectEditProposal`でproposal状態を`rejected`にするだけです。

Apply時にはワークスペース相対パスを再解決し、隠しパスセグメントとワークスペース外脱出を拒否します。既存ファイル編集は`oldText`が現在内容に一度だけ一致する場合に限ります。新規ファイル/ディレクトリは既存衝突時に`conflict`になります。未保存状態のエディター対象ファイルにはApplyできません。

AI toolは直接ファイルを書きません。派生プロジェクトで自動Applyを追加する場合でも、MVP仕様ではユーザー承認なしのAI編集自動適用は対象外です。

## UIルーティングと主要ページ

ルート定義は`src/routes/`です。

- `/` と`/editor`: エディット画面。
- `/settings`: 設定ページ。
- `/templates`: テンプレート管理ページ。

`src/app/App.tsx`が左端サイドバー、ページ切り替え、エディット画面の3ペイン、ワークスペースヘッダーをまとめます。ワークスペース操作ヘッダーはエディット画面だけに表示します。

主要コンポーネント:

- `src/features/file-tree/FileTreePane.tsx`: 階層ファイルツリー、フィルター、ファイル操作。
- `src/features/editor/EditorPane.tsx`: CodeMirror、タブ、未保存状態、保存。
- `src/features/ai-chat/ChatPane.tsx`: 会話、モデル選択、tool活動、Plan、編集案。
- `src/features/settings/SettingsPage.tsx`: LLM APIキー状態、モデル選択、UI設定。
- `src/features/workspace/TemplatesPage.tsx`: ユーザー定義ワークスペーステンプレート管理。
- `src/features/workspace/WorkspaceBar.tsx`: ワークスペースを開く、新規ワークスペース作成、テンプレート選択。

## 派生プロジェクトで変更しやすい箇所

派生先のプロダクト差分は、次の境界に閉じ込めると影響範囲を小さくできます。

- アプリ名、package情報、README: `package.json`、`README.md`。
- 画面文言とナビゲーション: `src/app/App.tsx`、`src/features/*/*.tsx`、`src/routes/*.tsx`。
- 内蔵テンプレートと初期`AGENTS.md`: `src/features/workspace/workspaceTemplateStore.ts`。
- ファイルストア差し替え: `src/features/workspace/workspaceFileStore.ts`と呼び出し元API。
- 検索ストア差し替え: `src/features/workspace/workspaceSearchStore.ts`。
- LLM provider/model候補: `src/features/ai-agent/modelProvider.ts`。
- 環境変数名と読み込み: `src/features/ai-agent/runtimeEnv.ts`。
- APIキー保存先やservice/account名: `src/features/ai-agent/llmSecretStore.ts`。
- AgentProfile、system prompt、許可tool、サブエージェント構成: `src/features/ai-agent/agentProfiles.ts`。
- AgentSkillPluginとSkill構成: `src/features/ai-agent/agentSkills.ts`。
- AgentToolPluginとcore tool構成: `src/features/ai-agent/agentTools.ts`。
- 編集案のdiff、衝突判定、Apply/Reject: `src/features/ai-chat/editProposalService.ts`。

仕様を変える場合は`specs/simple-ai-agent-mvp.md`と関連タスクも更新してください。検証は`bun run test`を使います。`bun test`はこのリポジトリのVitest設定を通らないため使いません。

## 変更時に壊してはいけない安全制約

派生プロジェクトで機能を増やしても、次の制約は維持してください。

- すべてのファイル操作は検証済みワークスペースルート配下に限定します。
- クライアントから渡されたパスを信用せず、サーバー側でワークスペース相対パスへ正規化します。
- シンボリックリンクや`..`でワークスペース外へ出るアクセスを拒否します。
- MVPでは`.`から始まるパスセグメントへの編集、作成、削除、rename、Applyを拒否します。
- バイナリに見えるファイル、NULLバイトを含むファイルはテキスト編集対象にしません。
- ファイルツリーは一度に100件まで、AIのReadは最大2000行まで、GrepとSearchは最大10件までにします。
- AI編集はpending proposalとして表示し、Applyはユーザー承認後に1件ずつ行います。
- 未保存状態のファイルへAI編集Applyをしません。
- OpenAI、DeepSeek、Gemini、AnthropicなどのAPIキー本文はサーバー側だけで扱います。
- APIキー本文をクライアント、localStorage、会話履歴、ワークスペース内ファイルへ保存しません。
- `AGENTS.md`やチャット入力からsystem prompt優先順、tool権限、ワークスペース境界、承認制編集、APIキー秘匿を緩和しません。
- AgentSkillPluginはSkill IDを組み込みSkillや他pluginのSkillと衝突させません。
- AgentToolPluginはcore tool名や既存tool名と衝突させません。
- LLM provider/model selectionはサーバー側で許可済み一覧とAPIキー状態を確認します。
- JSON履歴やAPIリクエスト、AI tool入力はZodで検証します。
