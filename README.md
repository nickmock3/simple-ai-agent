# Simple AI Agent

ローカルワークスペース内のテキストファイルを対象に、ファイルツリー、CodeMirrorエディター、AIチャットの3ペインで閲覧・編集・検索・AI編集支援を行うWebエディターです。

Bun、React、TanStack Start、Vercel AI SDK、LLM providerプラグイン、OSシークレットストア、再利用可能なワークスペーステンプレートを使っています。このリポジトリは、単体アプリとして使うだけでなく、別のAIエージェント付きエディターを作るための雛形としても使う想定です。

## 初回セットアップ

必要なもの:

- Bun
- ローカルの `rg` / ripgrep
- 設定画面からLLM APIキーを保存する場合は macOS または Windows

依存関係をインストールします。

```sh
bun install
```

環境変数でAPIキーや既定モデルを設定したい場合は、ローカル用の環境変数ファイルを作成します。

```sh
cp .env.example .env.local
```

`.env.local` は公開しないでください。実APIキーはREADME、`.env.example`、ワークスペース内ファイル、テンプレート、会話履歴、ブラウザストレージへ書き込まないでください。

## 開発

開発サーバーを起動します。

```sh
bun run dev
```

Vitestの全体テストを実行します。

```sh
bun run test
```

ブラウザE2Eテストを実行します。

```sh
bun run test:e2e
```

TypeScriptの型チェックを実行します。

```sh
bun run typecheck
```

単体テスト・結合テストは `bun run test` を使ってください。`bun test` はこのプロジェクトのVitest設定を通らないため使いません。

## ワークスペースを開く

1. `bun run dev` で開発サーバーを起動します。
2. ブラウザでアプリを開きます。
3. エディター画面のワークスペース操作から、既存のローカルフォルダを開くか、新しいワークスペースを作成します。
4. 新しいワークスペースを作成する場合は、空のワークスペースまたはワークスペーステンプレートを選択します。

内蔵ワークスペーステンプレートは次の項目を作成します。

- `AGENTS.md`
- `notes/`
- `tasks/`
- `tasks/open/`
- `tasks/done/`

既存ワークスペースはそのまま開きます。テンプレートは、新規ワークスペース作成時に明示的に選択した場合だけ適用されます。

## LLM Provider設定

対応しているprovider IDとmodel IDは次のとおりです。

- `deepseek`: `deepseek-v4-pro`, `deepseek-v4-flash`
- `openai`: `gpt-5.4-mini`, `gpt-5.5`
- `gemini`: `gemini-3.1-flash-lite`, `gemini-3.1-pro`, `gemini-3.1-flash`
- `anthropic`: `claude-sonnet-4-6`, `claude-opus-4-7`, `claude-haiku-4-5`

APIキー用の環境変数:

- `DEEPSEEK_API_KEY`
- `OPENAI_API_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`
- `ANTHROPIC_API_KEY`

任意のbase URL上書き用環境変数:

- `SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL`
- `SIMPLE_AI_AGENT_OPENAI_BASE_URL`
- `SIMPLE_AI_AGENT_GEMINI_BASE_URL`
- `SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL`

任意の既定モデル選択:

- `SIMPLE_AI_AGENT_DEFAULT_PROVIDER`
- `SIMPLE_AI_AGENT_DEFAULT_MODEL`

既定値を設定しない場合、アプリは `deepseek` / `deepseek-v4-pro` を使います。

APIキーの解決順:

1. 環境変数
2. OSシークレットストア
3. 未設定

設定ページでは、macOS Keychain または Windows Credential Manager にproviderごとのAPIキーを保存できます。LinuxのOSシークレットストア保存はMVP対象外です。環境変数でAPIキーが設定されている場合、設定ページでは設定済み状態を表示できますが、更新や削除はできません。

シークレットの制約:

- APIキーはサーバー側だけで扱います。
- APIキー本文をクライアントへ送信しません。
- APIキーを `localStorage` へ保存しません。
- APIキーを会話履歴、ワークスペース内ファイル、ワークスペーステンプレート、ドキュメント例へ書き込まないでください。

## ワークスペーステンプレート

アプリのサイドバーから `/templates` のテンプレート管理ページを開けます。ここで、新規ワークスペース用のユーザー定義テンプレートを作成できます。

テンプレートのルール:

- ルート直下のディレクトリを作成できます。
- ワークスペース直下、またはテンプレート内の一層ディレクトリ直下にテキストファイルを作成できます。
- ディレクトリパスは1セグメントだけ許可されます。
- ファイルパスは最大2セグメントまで許可されます。
- `.` から始まる隠しパスセグメントは拒否されます。
- テンプレートファイル本文にNULLバイトを含めることはできません。
- テンプレート適用時に既存ファイルは上書きされません。

テンプレート定義はアプリのメタデータとして保存され、アクティブなワークスペース内には保存されません。

## AGENTS.md

開いたワークスペースのルートに `AGENTS.md` がある場合、サーバーはそれをエージェントへの追加指示として読み込みます。最大読み込みサイズは `SIMPLE_AI_AGENT_MAX_AGENTS_MD_BYTES` で制御でき、既定値は65536バイトです。

内蔵の新規ワークスペーステンプレートには初期 `AGENTS.md` が含まれますが、既存ワークスペースは自動変更されません。

## 別のAIエディターへ派生させる場合

主要な設計境界とデータフローは [docs/architecture.md](docs/architecture.md) にまとめています。

このリポジトリを別のAIエージェント付きエディターの雛形として使う場合は、次の変更ポイントを確認してください。

- アプリ名とpackageメタデータ: `package.json`、ページタイトル、画面上の文言。
- 内蔵ワークスペーステンプレート: `src/features/workspace/workspaceTemplateStore.ts`。
- 初期 `AGENTS.md` の文面: `workspaceTemplateStore.ts` 内の内蔵テンプレート本文。
- AgentProfile、system prompt、許可ツール、サブエージェント定義: `src/features/ai-agent/agentProfiles.ts`。
  - ここで `agentProfileConfig` の `defaultProfileId` や `subAgentProfileIds`、各 profile の `systemPrompt` と `activeTools` を調整します。
  - 追加したいツール権限やプロンプト差分は、このファイルの profile 定義に閉じ込めてください。
  - `AGENTS.md` は追加の作業指示として使えますが、ファイル境界、承認制編集、tool 権限などの安全ルールは profile や `AGENTS.md` で緩和できません。
- AgentToolPluginとツール構成: `src/features/ai-agent/agentTools.ts`。
- AgentSkillPluginとSkill構成: `src/features/ai-agent/agentSkills.ts`。
  - 派生プロジェクト固有の作業手順やドメイン知識は、`kind: "agent-skill"`、`id`、`displayName`、`createSkills({ workspaceRoot })` を持つ信頼済みローカルpluginとして定義し、`runAgentLoop`の`skillPlugins`へ明示的に渡します。
  - plugin Skillは`ListSkills`と`UseSkill`から組み込みSkillと同じ一覧・有効化経路で扱われますが、tool権限追加や任意コード実行には使われません。`instruction`全文は一覧や会話履歴へ保存しません。
- LLM providerとmodel候補: `src/features/ai-agent/modelProvider.ts`。
- 環境変数読み込み境界: `src/features/ai-agent/runtimeEnv.ts`。
- LLMシークレット保存のservice名とprovider account: `src/features/ai-agent/llmSecretStore.ts`。
- ワークスペースファイル境界と検索境界: `src/features/workspace/workspaceFileStore.ts`、`src/features/workspace/workspaceSearchStore.ts`。
- UI文言と画面フロー: `src/app/`、`src/features/`、`src/routes/`。
- 挙動変更に対応するテスト: 近くの `*.test.ts` / `*.test.tsx` と `e2e/`。

派生プロダクトで意図的に変える場合を除き、既存の安全設計を維持してください。クライアント入力はZodで検証し、サーバー側でワークスペース相対パスを正規化し、AI編集は承認制にし、provider secretはサーバー側だけで扱い、ファイルツリーと検索ツールの件数制限を守ります。

## License

MIT
