# シンプルAIエージェント MVP仕様

## 概要

ユーザーが選択したローカルワークスペース内のテキストファイルを対象に、閲覧・編集・検索・AIによる編集支援を行うWebアプリケーションを作成する。

アプリケーションは小さなAI付きテキストIDEとして動作する。

実装タスクの進め方は`specs/development-workflow.md`に従う。

- 左端サイドバー: 画面切り替えナビゲーション
- 左ペイン: ファイルツリー
- 中央ペイン: CodeMirrorテキストエディター
- 右ペイン: AIチャット

ワークスペース内のファイルは、バイナリまたはテキストとして安全に扱えないと判断されない限り、拡張子に関係なくテキストとして扱う。

## 目的

- Web UIからローカルワークスペースを選択できるようにする。
- 選択したワークスペースのファイルツリーを表示する。
- CodeMirrorでファイルを開き、編集し、保存できるようにする。
- AIチャットからワークスペース内のファイルを調査し、編集案を作成できるようにする。
- ワークスペース直下の`AGENTS.md`をエージェントへの追加指示として読み込めるようにする。
- ファイル探索と本文検索は検索ストア境界越しに扱い、ローカル実装では`ripgrep`を使う。
- チャット履歴をJSONで保存する。
- MVPではAIによるファイル編集を必ずユーザー承認制にする。

## MVPで対象外とすること

- 複数ユーザーでの共同編集。
- 認証。
- リモートワークスペース。
- ベクトルデータベース検索。
- Git連携。
- バイナリファイル編集。
- ユーザー承認なしのAI編集自動適用。

## 技術スタック

- ランタイム: Bun
- 言語: TypeScript
- フロントエンド: React + TanStack Start
- エディター: CodeMirror
- スキーマ検証: Zod
- 単体/結合テスト: Vitest
- ブラウザ/e2eテスト: Playwright
- 検索バックエンド: 検索ストア境界越しのローカル`ripgrep`
- AI SDK: Vercel AI SDK
- AIプロバイダー: Vercel AI SDKの`@ai-sdk/deepseek`、`@ai-sdk/openai`、`@ai-sdk/google`、`@ai-sdk/anthropic`

## ワークスペース選択

アプリ起動直後は、アクティブなワークスペースがない状態にする。

Web UIに「ワークスペースを開く」操作を用意する。macOSではBunサーバー側から`osascript`を使ってネイティブのディレクトリ選択ダイアログを開き、選択された絶対パスをクライアントへ返す。

ネイティブ選択に失敗した場合は、手動パス入力などのフォールバックを許容する。

ワークスペースのルール:

- アクティブなワークスペースルートは絶対パスで保持する。
- すべてのファイル操作はワークスペースルート配下に限定する。
- シンボリックリンク経由でワークスペース外へ抜けられないようにする。
- 直近で開いたワークスペースはアプリのメタデータとして保存してよい。

### 新規ワークスペーステンプレート

MVPでは、既存のワークスペースを開く操作とは別に、ユーザーが明示的に選んだ場合だけ新規ワークスペース向けの内蔵テンプレートを適用できる。

テンプレートは、サーバー側のアプリ内定義テンプレートと、UIで作成・編集したユーザー定義テンプレートを扱えるようにする。初期状態では、以下を作成するアプリ内定義テンプレートを用意する。

- `AGENTS.md`
- `notes/`
- `tasks/`
- `tasks/open/`
- `tasks/done/`

ユーザー定義テンプレートは、新規ワークスペース作成時に繰り返し使うための軽量な雛形として扱う。MVPでテンプレートに含められる項目は以下だけとする。

- ワークスペース直下に作成するディレクトリ
- ワークスペース直下またはテンプレート内ディレクトリ直下に作成するテキストファイル

テンプレート内ディレクトリは一層のみ作成できる。`docs/notes/`のような二層以上のディレクトリ作成はMVP対象外とする。テキストファイルは、テンプレート内の一層ディレクトリ配下には置けるが、さらに深い階層には置けない。

テンプレートエディターページを用意する。

- 左端サイドバーからテンプレート管理ページへ移動できる。
- ルートは`/templates`とする。
- テンプレート一覧、テンプレート新規作成、名前変更、削除、項目追加、項目削除、テキストファイル本文編集ができる。
- ディレクトリ項目は名前だけを編集できる。
- ファイル項目はパスと本文を編集できる。
- テンプレート適用前に、作成予定のディレクトリとファイルの一覧を確認できる。
- テンプレート管理ページはエディット画面の3ペインレイアウト内に表示しない。

テンプレート選択UIを用意する。

- 新規ワークスペーステンプレートを適用する操作では、アプリ内定義テンプレートとユーザー定義テンプレートから1つ選択できる。
- テンプレートを選択せず、空のワークスペースとして開始する選択肢も用意する。
- 選択中テンプレートの作成予定項目を適用前に表示する。
- 既存ワークスペースを開く操作では、テンプレートを自動適用しない。

テンプレート適用のルール:

- 適用先は検証済みのアクティブワークスペースルート配下に限定する。
- テンプレート内の各パスも、ワークスペースルート基準で正規化し、ワークスペース外へ抜けるパスを拒否する。
- `.`から始まるセグメントを含むテンプレートパスは拒否する。
- テンプレート内のディレクトリは一層までとし、二層以上のディレクトリパスを拒否する。
- テンプレート内のファイルパスは、ワークスペース直下または一層ディレクトリ直下だけ許可する。
- テンプレート内のファイル本文はテキストとして扱える内容だけ許可し、NULLバイトを含む内容は拒否する。
- 既存祖先ディレクトリがシンボリックリンクの場合、実体パスがワークスペース外へ出るなら拒否する。
- 既存ファイルはユーザー承認なしに上書きしない。`AGENTS.md`などテンプレートファイルが既に存在する場合は、衝突エラーとして適用を止める。
- 既存ディレクトリは作成済みとして扱ってよいが、その配下へ作成する前にシンボリックリンク脱出検証を行う。
- 適用後はファイルツリーを更新する。

ユーザー定義テンプレート保存のルール:

- テンプレート定義はアプリのメタデータとして保存し、ワークスペース内ファイルには保存しない。
- テンプレート定義の読み込み、保存、削除APIはZodで入力を検証する。
- テンプレート名は空文字を拒否する。
- テンプレート内のパスは保存時と適用時の両方で検証する。
- テンプレート内にAPIキーなどのシークレットを保存しないようUIで注意喚起してよいが、通常のテキスト本文として保存される点はユーザー操作に委ねる。

## 画面構成

アプリケーションは、左端に細いサイドバーを持つアプリシェルで構成する。サイドバーからTanStack Startのページルーティングでエディット画面と設定ページを切り替えられる。

ページ構成:

- `/` はエディット画面へ遷移またはエディット画面を表示する。
- `/editor` はエディット画面を表示する。
- `/settings` は設定ページを表示する。
- `/templates` はテンプレート管理ページを表示する。
- 左端サイドバーはルートレイアウトに置き、現在のルートに応じた選択状態を表示する。
- ワークスペースを開く、現在のワークスペース表示、新規ワークスペーステンプレート適用などのワークスペース操作ヘッダーはエディット画面だけに表示し、設定ページとテンプレート管理ページには表示しない。
- 既存の`/api/*`エンドポイントは当面維持してよい。TanStack Start Server Routesへの移行は別途検討する。

エディット画面は3つのリサイズ可能なペインで構成する。

各ペインは独立してスクロールできるようにする。左ペインのファイルツリー、中央ペインのエディター、右ペインのチャット履歴は、それぞれの内容がペイン高を超えた場合にペイン内だけでスクロールし、他ペインのスクロール位置に影響しない。

1. 左端サイドバー
   - アプリ全体の左端に細く固定表示する。
   - エディット画面、テンプレート管理ページ、設定ページへ移動できるアイコンボタンを表示する。
   - 現在表示中の画面が分かる選択状態を表示する。
   - サイドバーはファイルツリーペインのリサイズ対象に含めない。
   - 画面切り替えはTanStack Startのルート遷移として扱い、単一コンポーネント内のクライアント状態だけでページを切り替えない。

2. ファイルツリーペイン
   - アクティブなワークスペース配下のファイルとディレクトリを表示する。
   - ファイルとディレクトリはワークスペース相対パスのフラット一覧ではなく、階層構造として表示する。
   - ディレクトリの展開・折りたたみに対応する。
   - ディレクトリ行はファイル行と視覚的に区別でき、子要素は階層に応じてインデントされる。
   - ファイルを選択すると、選択中のファイルがツリー上で分かるように表示する。
   - ファイル名フィルターに対応する。
   - フィルター時は一致したファイルまたはディレクトリだけでなく、一致項目へ到達するために必要な親ディレクトリも表示する。
   - `.git`、`node_modules`、`dist`、`.data`などのノイズになりやすいディレクトリは既定で非表示にする。
   - MVPでは表示するファイル数の上限を100件にする。上限を超えた場合は、フィルターや検索で絞り込む導線を出す。

3. エディターペイン
   - CodeMirrorを使う。
   - 選択したファイルをテキストとして開く。
   - 未保存状態を追跡する。
   - 明示的な保存操作に対応する。
   - 承認済みAI編集が現在開いているファイルに影響した場合、表示内容を更新する。

4. チャットペイン
   - 保存済みの会話メッセージを表示する。
   - ユーザーのプロンプトをサーバー側エージェントへ送信する。
   - チャット入力周辺に現在のLLM provider/modelが分かるコンパクトなモデル選択UIを表示する。
   - チャットペインのモデル選択は設定ページのAIモデル設定と同じ状態を共有し、`/api/llm/providers`が返す許可済みprovider/model一覧だけを表示する。
   - APIキー未設定などで利用不可のモデルはチャットペインでも選択不可にし、利用不可理由を表示する。
   - チャット送信時は選択中の`providerId`/`modelId`を`modelSelection`として送る。
   - ツール実行状況を簡潔に表示する。
   - 現在のチャット実行中にAIが更新する短命なPlanブロックを表示する。
   - 保留中の編集案をdiffプレビューとApply/Reject操作付きで表示する。

5. テンプレート管理ページ
   - 左端サイドバーのテンプレートアイコンから表示できる。
   - テンプレート管理ページは`/templates`の通常ページとして表示する。
   - テンプレート管理ページはエディット画面の3ペインレイアウト内に表示しない。
   - ユーザー定義テンプレートの一覧、作成、編集、削除ができる。
   - テンプレートに追加できる項目は、一層ディレクトリとテキストファイルだけに限定する。
   - 保存前にテンプレート名、パス、階層、テキスト本文の基本検証結果を表示する。
   - アプリ内定義テンプレートは閲覧・複製できてよいが、直接編集または削除はできない。

6. 設定ページ
   - 左端サイドバーの設定アイコンから表示できる。
   - 設定はモーダルではなく`/settings`の通常ページとして表示する。
   - 設定ページはエディット画面の3ペインレイアウト内に表示しない。
   - AIモデル設定は`/api/llm/providers`が返す許可済みprovider/model一覧だけを表示し、選択した`providerId`/`modelId`を次回チャット送信の`modelSelection`に使う。
   - APIキー未設定などで利用不可のモデルは選択不可にし、利用不可理由を表示する。
   - LLM APIキーは設定ページから入力・保存・削除できる。ただし、APIキー本文をクライアント側の永続ストレージへ保存してはならない。
   - 保存済みAPIキーは再表示しない。設定ページでは、providerごとの「設定済み / 未設定」と、必要な場合だけ末尾4文字などの非機密メタデータを表示する。
   - base URLなどの高度な接続設定はMVPでは環境変数のみで扱い、設定ページから入力・保存・表示しない。
   - UI設定として、エディターの行折り返し、左ペインのノイズディレクトリ表示、最後に開いたワークスペース復元を切り替えられる。
   - UI設定とモデル選択はクライアント側の`localStorage`に保存する。不正、古い、または現在の許可済みモデル一覧に合わない保存値は安全な既定値へフォールバックする。
   - `localStorage`にはAPIキー、base URL、その他シークレット値を保存しない。

## ファイル取り扱い

対象可否の判断に拡張子は使わない。

サーバーは以下の安全策を入れた上で、ファイルをテキストとして扱う。

- ローカルFS上のワークスペース操作は`WorkspaceFileStore`境界越しに扱う。MVPではローカルFS向けの関数実装のみを用意し、SQLite/D1などの仮想ファイルストアは将来拡張とする。
- ファイルストア境界はOOPライクなクラスインスタンスより、FPライクな`WorkspaceFileContext`と関数群を優先する。feature層はcontextとワークスペース相対パス、テキスト操作の意図を明示的に渡す。
- ローカルFS向け実装は`realpath`、シンボリックリンク脱出検証、OS絶対パス解決などのローカルFS固有処理を境界内に閉じ込める。
- サンプル内容にNULLバイトを含むファイルは拒否または非表示にする。
- 直接エディターで開くには大きすぎるファイルを拒否する。
- 読み取り不能なファイルには明確なエラーを返す。
- すべてのパスをワークスペースルート基準で正規化・検証する。
- MVPではワークスペース相対パスのいずれかのセグメントが`.`から始まるファイルは編集不可にする。
- `.`から始まるファイルやディレクトリは、必要に応じて検索・読み取り対象にはできるが、`Edit`とエディター保存では拒否する。
- ワークスペース直下の`AGENTS.md`は通常のテキストファイルとして扱い、ユーザーもエージェントも閲覧・編集できる。エージェントによる編集は他のファイルと同じく承認制にする。
- ファイルツリーで一度に扱うファイル数の上限は100件にする。
- AIの`Read`で返す内容は最大2000行にする。超過時は切り詰めたことを明示する。
- `Grep`と`Search`の返却件数は最大10件にする。

## AIエージェント

AIエージェントはサーバー上で実行する。クライアントへAPIキーを渡してはならない。

AI呼び出し、ストリーミング、ツール呼び出しはVercel AI SDKを使って実装する。

LLMプロバイダーはOpenAI、DeepSeek、Gemini、Anthropicを切り替えられるようにする。APIキーはサーバー側だけで扱い、クライアントへ渡してはならない。クライアントから送信できるのは、サーバーが許可した`providerId`と`modelId`、および設定ページから保存・削除するためのAPIキー入力値のみとする。

環境変数の読み込みはサーバー起動時またはAPIハンドラー生成時の小さな設定読み込み境界に集約する。LLMプロバイダー生成、モデル選択、利用可能モデル一覧の判定では`process.env`や`NodeJS.ProcessEnv`を直接扱わず、読み込み済みのアプリ設定オブジェクトとシークレットストア境界を注入して使う。

LLM APIキー保存はサーバー側の`LlmSecretStore`境界に集約する。対象OSはmacOSとWindowsのみとし、macOSではKeychain、WindowsではCredential Managerを使う。LinuxはMVP対象外とし、OSシークレットストア保存APIは明確な未対応エラーを返す。環境変数で指定されたAPIキーは引き続き利用でき、シークレットストアより優先する。

APIキー解決の優先順位:

1. 環境変数
2. OSシークレットストア
3. 未設定

`LlmSecretStore`は少なくとも以下の操作を提供する。

```ts
type LlmSecretProviderId = "openai" | "deepseek" | "gemini" | "anthropic";

type LlmSecretStatus = {
  providerId: LlmSecretProviderId;
  source: "env" | "system" | "missing";
  isConfigured: boolean;
  maskedSuffix?: string;
  canUpdate: boolean;
  canDelete: boolean;
};

type LlmSecretStore = {
  getApiKey(providerId: LlmSecretProviderId): Promise<string | null>;
  getStatus(providerId: LlmSecretProviderId): Promise<LlmSecretStatus>;
  setApiKey(providerId: LlmSecretProviderId, apiKey: string): Promise<void>;
  deleteApiKey(providerId: LlmSecretProviderId): Promise<void>;
};
```

シークレット保存のルール:

- APIキー本文はレスポンス、ログ、会話履歴、チャットイベント、`localStorage`、ワークスペース内ファイル、`.data`配下のJSONに保存・表示しない。
- APIキー入力値はZodでprovider IDと空文字でない文字列を検証する。
- 保存後のAPIレスポンスはステータスだけを返し、APIキー本文を返さない。
- 環境変数由来のAPIキーはUIから上書き・削除しない。UIでは環境変数で設定済みであることと、アプリ内から変更できないことを表示する。
- OSシークレットストア由来のAPIキーはUIから更新・削除できる。
- providerごとの保存名はアプリ固有のservice/account名に固定し、ワークスペースパスやチャット内容を含めない。
- base URLなどAPIキー以外の接続設定はMVPではOSシークレットストアへ保存しない。

プロバイダー固有の初期化、APIキー名、base URL、モデル生成方法は、LLMプロバイダープラグイン境界に閉じ込める。アプリケーションコードは特定プロバイダー固有の型や初期化処理へ直接依存しすぎないようにする。

プロバイダー境界の例:

```ts
import type { LanguageModel } from "ai";

export type ModelProvider = {
  getLanguageModel(modelId: string): LanguageModel;
};
```

LLMプロバイダープラグインの最小イメージ:

```ts
type LlmProviderId = "openai" | "deepseek" | "gemini" | "anthropic";

type LlmModelDefinition = {
  id: string;
  displayName: string;
  supportsTools: boolean;
};

type LlmProviderPlugin = {
  kind: "llm-provider";
  id: LlmProviderId;
  displayName: string;
  envKey: string;
  models: LlmModelDefinition[];
  createModel(modelId: string): LanguageModel;
};
```

最初にサポートするモデル:

- `deepseek`
  - provider package: `@ai-sdk/deepseek`
  - APIキー: `DEEPSEEK_API_KEY`
  - base URL: `SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL`
  - モデル:
    - `deepseek-v4-pro`
    - `deepseek-v4-flash`
- `openai`
  - provider package: `@ai-sdk/openai`
  - APIキー: `OPENAI_API_KEY`
  - base URL: `SIMPLE_AI_AGENT_OPENAI_BASE_URL`
  - モデル:
    - `gpt-5.4-mini`
    - `gpt-5.5`
- `gemini`
  - provider package: `@ai-sdk/google`
  - APIキー: `GOOGLE_GENERATIVE_AI_API_KEY`
  - base URL: `SIMPLE_AI_AGENT_GEMINI_BASE_URL`
  - モデル:
    - `gemini-3.1-flash-lite`
    - `gemini-3.1-pro`
    - `gemini-3.1-flash`
- `anthropic`
  - provider package: `@ai-sdk/anthropic`
  - APIキー: `ANTHROPIC_API_KEY`
  - base URL: `SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL`
  - モデル:
    - `claude-sonnet-4-6`
    - `claude-opus-4-7`
    - `claude-haiku-4-5`

モデルIDは各AI SDK providerに渡す値として扱う。実装時点のproviderが要求する正式なモデルIDと異なる場合は、仕様・タスクを更新して実装と一致させる。

既定の選択は環境変数で指定する。

```text
SIMPLE_AI_AGENT_DEFAULT_PROVIDER=deepseek
SIMPLE_AI_AGENT_DEFAULT_MODEL=deepseek-v4-pro
```

未指定時は`deepseek` / `deepseek-v4-pro`を使う。

プロバイダー・モデル選択のルール:

- サーバーは登録済みの`LlmProviderPlugin`だけを許可する。
- サーバーは選択されたプロバイダーの`models`に含まれる`modelId`だけを許可する。
- ツール実行を伴うエージェントでは、`supportsTools: true`のモデルだけを選択可能にする。
- 未知の`providerId`、未知の`modelId`、必要なAPIキー不足は明確なエラーにする。
- `runAgentLoop`はプロバイダー固有の分岐を持たない。
- DeepSeek、OpenAI、Gemini、Anthropic固有の設定は、それぞれのLLMプロバイダープラグインに閉じ込める。
- 会話履歴には必要に応じて`providerId`と`modelId`を保存してよいが、APIキーやbase URLなどのシークレットは保存しない。

チャットAPIは、任意のモデル選択を受け取れるようにする。

```ts
type ChatModelSelection = {
  providerId: "openai" | "deepseek" | "gemini" | "anthropic";
  modelId: string;
};
```

`modelSelection`が省略された場合はサーバー側の既定選択を使う。UIからの切り替えは、サーバーが返す許可済みプロバイダー・モデル一覧を使って行う。APIキーの入力・保存・削除は設定ページから行い、APIキー本文の表示・再取得は行わない。

エージェント実行はVercel AI SDKの型に合わせる。

- メッセージ表現はAI SDKの`CoreMessage`またはUI連携に適した`UIMessage`を基準にする。
- サーバー側の生成処理は原則として`streamText`を使う。
- ツール定義は`tool({ description, inputSchema, execute })`形式にする。
- 複数ステップのツール実行が必要な場合は、AI SDKの`stopWhen`やステップ制御を使う。
- UIに送るイベントは`streamText`の`fullStream`から、テキスト差分、ツール呼び出し、ツール結果、完了情報をアプリ用イベントへ変換する。

### ワークスペース指示ファイル

アクティブワークスペース直下に`AGENTS.md`が存在する場合、サーバー側で読み取り、エージェントのsystem promptへ追加する。

ルール:

- 読み込み対象はワークスペース直下の`AGENTS.md`のみとする。
- サブディレクトリ配下の`AGENTS.md`はMVPでは自動読み込みしない。
- `AGENTS.md`が存在しない場合は追加指示なしで実行する。
- `AGENTS.md`は通常のテキストファイルとしてファイルツリー、エディター、AIツールの対象にできる。
- ユーザーはエディターで`AGENTS.md`を編集・保存できる。
- エージェントは`Read`、`Edit`、`Create`で`AGENTS.md`を扱える。ただし`Edit`と`Create`は他のファイルと同じくユーザー承認制にする。
- `AGENTS.md`の内容はアプリ固定の安全ルール、ワークスペース境界、承認制編集、APIキー秘匿、ツール制約を緩和できない。
- system promptの合成では、アプリ固定の安全・操作ルールを`AGENTS.md`より優先する。
- `AGENTS.md`はテキストとして安全に読める場合だけsystem promptへ追加する。NULLバイトを含む、読み取り不能、またはサイズ上限を超える場合は追加しない。
- `AGENTS.md`のsystem prompt読み込み上限は既定で64KiBとする。環境変数で変更できるようにしてよい。
- `AGENTS.md`の読み込み失敗はチャット実行全体の致命エラーにしない。必要に応じてUIイベントまたはログで理由を確認できるようにする。
- 会話履歴には`AGENTS.md`本文を毎回保存しない。必要な場合は、読み込み有無、ハッシュ、読み込み時刻などの軽量なメタデータに留める。

system promptの優先順:

1. アプリ固定の安全・操作ルール
2. `AgentProfile`の基本system prompt
3. 有効化済み`AgentSkill`の追加指示
4. ワークスペース直下`AGENTS.md`の追加指示
5. ユーザーのチャット入力

### エージェントループ設計

エージェントループは、メインエージェントと将来追加するサブエージェントで共通化する。

メインエージェント専用の実装にせず、共通の`runAgentLoop`にエージェントプロファイルを渡して振る舞いを切り替える。

プロファイルの例:

```ts
type AgentProfile = {
  id: string;
  name: string;
  systemPrompt: string;
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  stopWhen?: unknown;
  activeTools?: Array<
    | "Read"
    | "Edit"
    | "Create"
    | "CreateDirectory"
    | "Glob"
    | "Grep"
    | "Search"
    | "UpdatePlan"
    | "SpawnSubAgent"
    | "ListSkills"
    | "UseSkill"
  >;
};
```

差分は以下の設定で表現する。

- system prompt
- 利用可能ツール
- モデル名
- temperatureなどの生成パラメータ
- 最大ステップ数や停止条件
- UIへ表示するイベント粒度

MVPではメインエージェントから`SpawnSubAgent`でサブエージェントを起動できる最小基盤を持つ。サブエージェントプロファイルは、汎用調査用の`read-only-sub-agent`と、ワークスペース内検索に特化した`workspace-search-sub-agent`を持つ。どちらも利用可能ツールは`Read`、`Glob`、`Grep`、`Search`に限定する。

- エージェント実行関数にメインエージェント固有の分岐を埋め込まない。
- system promptをコード内に直書きで散らさない。
- ツールセットはサーバー側固定のプロファイルから選択できるようにする。
- `AgentProfile.activeTools`は、そのエージェントに許可するtool名のリストとして扱う。AI SDKへ渡す`tools`は、この許可リストで物理的に絞り込んだものだけにし、未許可toolは`activeTools`だけでなく`tools`本体にも含めない。
- プロファイルが存在しないtool名を参照している場合は、黙って無視せずエラーにする。
- クライアント、チャット入力、ワークスペース直下`AGENTS.md`は、任意のsystem promptやtool権限を追加・上書きできない。
- サブエージェントが使えるツールはサーバー側で固定し、クライアント入力やワークスペース指示で拡張しない。
- サブエージェントには`SpawnSubAgent`を渡さず、ネストしたサブエージェント起動を禁止する。
- サブエージェント実行には1回のメインエージェント実行あたりの起動回数やステップ数などの制限を設け、無制限なspawnや過剰な実行を防ぐ。
- サブエージェントもユーザー承認なしにファイルを書き換えてはならない。サブエージェントプロファイルでは編集案作成ツール、ファイル作成ツール、ディレクトリ作成ツール、plan更新ツール、Apply操作、ネストした`SpawnSubAgent`を持たない。
- 会話履歴には、必要に応じてどのエージェントが生成したメッセージかを記録できる余地を残す。

`workspace-search-sub-agent`は、検索語の分解、`Glob`、`Grep`、`Search`による候補収集、必要最小限の`Read`による確認、検索結果の要約を担当する。`Grep`と`Search`は最大10件、`Read`は最大2000行の既存制限を維持する。出力はメインエージェントが扱いやすいように、根拠ファイルと該当箇所、要約、次に読むべき候補を含む構造化されたテキストにする。メインエージェントと別のエージェントループを持たず、同じ`runAgentLoop`に検索用の`AgentProfile`を渡して実行する。

### AgentSkill

エージェントが必要に応じて作業手順や専門的な振る舞いを読み込めるように、信頼済みローカル定義の`AgentSkill`を扱う。

Skillは任意コード実行やtool権限追加ではなく、system promptへ合成する追加指示として扱う。エージェントは`ListSkills`と`UseSkill`ツールを使い、作業中に必要だと判断したSkillだけを有効化する。専用LLM routerを毎回呼ぶ方式はMVPでは採用しない。

最小の型イメージ:

```ts
type AgentSkill = {
  id: string;
  displayName: string;
  description: string;
  instruction: string;
  triggerHints?: string[];
  requiredTools?: string[];
};
```

Skillのルール:

- Skill定義はサーバー側の信頼済み設定境界に置く。組み込みSkillと、ローカルプロジェクト内の信頼済み`AgentSkillPlugin`から明示的に渡されたSkillを扱う。クライアント入力、チャット履歴、ワークスペース直下`AGENTS.md`から任意のSkill定義を注入できない。
- ワークスペース内の`.skills/`や外部パッケージからのSkill自動探索は対象外とする。
- `ListSkills`は利用可能なSkillの`id`、`displayName`、`description`、必要に応じて短い`triggerHints`だけを返す。`instruction`全文は返さない。
- `UseSkill`は`skillId`をZodで検証し、Skill registryに存在する組み込みSkillまたはplugin Skillだけを有効化する。
- `UseSkill`実行後、同じチャットリクエスト内の次のAI SDKステップから、有効化済みSkillの`instruction`をsystem promptへ合成する。
- `UseSkill`はSkillの有効化イベントをtool結果として返すが、Skill本文全文をチャット履歴へ保存しない。会話履歴には必要に応じて`skillId`、有効化時刻、表示名などの軽量メタデータだけを保存する。
- 同じSkillが複数回指定された場合は重複してsystem promptへ追加しない。
- Skillの`requiredTools`は権限拡張には使わない。`AgentProfile.activeTools`で既に許可され、実際に登録済みのtoolだけがAI SDKへ渡される。
- Skillの内容はアプリ固定の安全ルール、ワークスペース境界、承認制編集、APIキー秘匿、tool権限、サブエージェント制限を緩和できない。
- サブエージェントにSkill利用を許可するかは`AgentProfile.activeTools`で制御する。MVPではメインエージェントにだけ`ListSkills`と`UseSkill`を渡す。
- Skillが有効化されたことはチャットペインのツール実行状況で簡潔に表示できる。

## AIツール

エージェントは以下のツールを使用できる。

```ts
Read(path: string)
Edit(path: string, oldText: string, newText: string)
Create(path: string, content: string)
CreateDirectory(path: string)
Glob(pattern: string)
Grep(query: string, options?: GrepOptions)
Search(query: string)
UpdatePlan(items: PlanItem[])
SpawnSubAgent(profileId: string, purpose: string, prompt: string)
ListSkills()
UseSkill(skillId: string)
```

これらはアプリ組み込みのコアツールとして扱う。コアツールはMVPの基本機能であり、外部プラグインによって上書きまたは置き換えられてはならない。

ツールの入力・出力スキーマはZodで定義する。

実装ではVercel AI SDKの`tool`ヘルパーを使い、各ツールの`inputSchema`にZodスキーマを渡す。ツール本体のローカルファイル操作は既存のサービス層へ委譲し、AI SDKの`execute`内にファイルシステム処理を直接書き込みすぎない。

`UpdatePlan`は現在のチャットリクエスト中の作業順序を表示するための表示専用ツールとする。ファイル読み書き、編集案Apply、承認操作は行わず、チャットペインのplan状態だけを更新する。

plan itemは`id`、`title`、`status`、任意の`detail`を持つ。`status`は`pending` / `in_progress` / `completed` / `blocked` / `skipped`のいずれかとし、`in_progress`は同時に最大1件とする。

planはチャットリクエスト単位の実行状態として初期化し、新しいチャット送信へ前回の実行中planを引き継がない。会話履歴にplan表示データを保存する場合でも、再読み込み後の過去planは履歴表示として扱い、次回リクエストの実行中状態として復元しない。

`SpawnSubAgent`はメインエージェント専用の委譲ツールとする。入力はZodで検証し、`profileId`はサーバーが許可したサブエージェントプロファイルだけを受け付ける。実行結果はメインエージェントへ構造化して返し、エラーもチャット応答で扱える形にする。

`ListSkills`はメインエージェント専用のSkill一覧ツールとする。返却する内容はSkill選択に必要なメタデータだけに限定し、長いSkill本文を無条件にコンテキストへ投入しない。

`UseSkill`はメインエージェント専用のSkill有効化ツールとする。実行時に`skillId`を検証し、現在のチャットリクエストの実行状態へ有効化済みSkillとして追加する。`runAgentLoop`はAI SDKの次ステップ以降で有効化済みSkillの指示をsystem promptへ合成する。`UseSkill`はファイル読み書き、編集案Apply、tool権限追加、任意コード実行を行わない。

### AgentToolPlugin

将来、組み込みコアツールとは別に、信頼済みローカルコードとしてAIツールを追加できるようにする。

このプラグイン種別は`AgentToolPlugin`と呼び、最初に対応する`kind`は`"agent-tool"`のみとする。将来、別種のプラグインとしてエージェントプロファイルやスキルを追加する可能性があるため、汎用の`Plugin`ではなくツール追加専用の名前を使う。

最小の型イメージ:

```ts
import type { ToolSet } from "ai";

type AgentToolPlugin = {
  kind: "agent-tool";
  id: string;
  displayName: string;
  createTools(context: AgentToolPluginContext): ToolSet;
};
```

`AgentToolPlugin`のルール:

- プラグインはAI SDKの`ToolSet`を返す。
- プラグインが提供する各ツールは、AI SDKの`tool({ description, inputSchema, execute })`形式で定義する。
- ツールの使い方、実行条件、読み取り専用か変更案を作るかなどの説明は、原則として各ツールの`description`に書く。
- プラグイン単位のsystem prompt追加はMVPでは必須にしない。
- プラグインツール名がコアツール名と衝突する場合はエラーにする。
- 複数プラグイン間でツール名が衝突する場合もエラーにする。
- プラグインは信頼済みローカルコードとして扱う。任意コード実行を完全に隔離する仕組みはMVP範囲外とする。
- ただし、プラグインがワークスペース操作を行う場合は、可能な限り既存の安全なサービス層を使う。
- コアの安全ルール、ワークスペース境界、AI編集承認制、APIキー秘匿は、プラグインによって緩和できない。

`AgentToolPluginContext`には、プラグインに渡してよい実行コンテキストだけを含める。

想定する内容:

```ts
type AgentToolPluginContext = {
  workspaceRoot: string;
  services: {
    readWorkspaceFile: unknown;
    globWorkspace: unknown;
    grepWorkspace: unknown;
    searchWorkspace: unknown;
    createEditProposal: unknown;
    createFileProposal: unknown;
    createDirectoryProposal: unknown;
  };
};
```

実装では、`createAgentTools`が以下を合成する。

```text
createAgentTools
  -> createCoreAgentTools
  -> enabled AgentToolPlugin の createTools
  -> ツール名衝突チェック
  -> core tools と plugin tools をマージ
```

`AgentProfile.activeTools`は、コアツールだけでなく有効な`AgentToolPlugin`が提供するツール名も扱えるようにする。存在しないツール名が指定された場合は、黙って無視せず、開発時に原因が分かるエラーとして扱う。

### AgentSkillPlugin

組み込みSkillとは別に、ローカルプロジェクト内の信頼済みpluginから`AgentSkill`を追加できるようにする。

このプラグイン種別は`AgentSkillPlugin`と呼び、Skill定義だけを追加する。`AgentSkillPlugin`はAI toolを登録せず、任意コード実行やtool権限追加の仕組みとして扱わない。

最小の型イメージ:

```ts
type AgentSkillPlugin = {
  kind: "agent-skill";
  id: string;
  displayName: string;
  createSkills(context: AgentSkillPluginContext): AgentSkill[];
};
```

`AgentSkillPlugin`のルール:

- pluginはローカルプロジェクト内の信頼済みコードとして扱う。外部パッケージやワークスペース内任意ファイルからの自動探索はMVP範囲外とする。
- pluginが返すSkillは、組み込みSkillと同じ`AgentSkill`検証を通す。
- Skill IDは全Skillで一意にする。組み込みSkillとplugin Skill、または複数plugin間でIDが衝突した場合はエラーにする。
- `ListSkills`は組み込みSkillと有効な`AgentSkillPlugin`由来のSkillを同じ一覧として扱う。
- `UseSkill`は組み込みSkillとplugin Skillを同じ検証経路で有効化する。
- plugin Skillの`instruction`もsystem promptへ合成する追加指示であり、安全ルール、ワークスペース境界、承認制編集、APIキー秘匿、tool権限、サブエージェント制限を緩和できない。
- plugin Skillの`requiredTools`は権限拡張には使わない。実際にAI SDKへ渡すtoolは`AgentProfile.activeTools`で許可されたものだけにする。
- `AgentSkillPluginContext`には、Skill作成に必要な最小限の設定だけを渡す。ファイル読み書きや外部通信のサービスは原則として渡さない。
- plugin由来Skillであることは、デバッグやUI表示のために`pluginId`などのメタデータとして保持してよい。ただしSkill本文全文を会話履歴へ保存しない。

想定する内容:

```ts
type AgentSkillPluginContext = {
  workspaceRoot: string;
};
```

実装では、Skill registryが以下を合成する。

```text
createAgentSkillRegistry
  -> built-in AgentSkill definitions
  -> enabled AgentSkillPlugin の createSkills
  -> Skill ID 衝突チェック
  -> ListSkills / UseSkill が参照するSkill registryを作成
```

### Read

アクティブなワークスペース内のテキストファイルを読む。

ルール:

- パスはワークスペース配下に解決されなければならない。
- バイナリに見えるファイルは拒否する。
- 大きいファイルは明示的な切り詰めマーカー付きで一部だけ返してよい。

### Edit

編集案を作成する。即時にディスクへ書き込まない。

MVPでの編集動作:

- 完全一致のテキスト置換を行う。
- `oldText`が曖昧でないことを確認する。原則として完全一致が1箇所だけの場合に成功する。
- diffプレビューを生成する。
- ファイルへの書き込み前にユーザー承認を必須にする。
- 1回のAI応答で複数の編集案を作成してよい。
- 複数の編集案がある場合も、Applyは1件ずつ行う。
- ワークスペース相対パスのいずれかのセグメントが`.`から始まるファイルは編集案作成またはApply時に拒否する。

Apply時の動作:

- 現在のファイルを再読み込みする。
- `oldText`が想定どおり一致することを確認する。
- 確認後にのみ書き込む。
- 編集案作成後にファイルが変更されていた場合はconflictとして返す。
- 対象ファイルがエディターで未保存状態の場合はApply不可にし、先に保存または変更破棄を求める。

### Create

新規ファイル作成案を作成する。即時にディスクへ書き込まない。

MVPでの作成動作:

- `path`と`content`を受け取り、対象パスの新規ファイル作成案を作成する。
- 対象ファイルが既に存在する場合は作成案を拒否する。
- diffプレビューは`/dev/null`から対象ファイルへの追加として生成する。
- ファイルへの書き込み前にユーザー承認を必須にする。
- 1回のAI応答で複数の作成案を作成してよい。
- 複数の作成案がある場合も、Applyは1件ずつ行う。
- ワークスペース相対パスのいずれかのセグメントが`.`から始まるファイルは作成案作成またはApply時に拒否する。

Apply時の動作:

- 対象ファイルがまだ存在しないことを再確認する。
- 確認後にのみ書き込む。
- 作成案作成後に対象ファイルが作成されていた場合はconflictとして返す。
- 対象ファイルがエディターで未保存状態の場合はApply不可にし、先に保存または変更破棄を求める。

### CreateDirectory

新規ディレクトリ作成案を作成する。即時にディスクへ書き込まない。

MVPでの作成動作:

- `path`を受け取り、対象パスの新規ディレクトリ作成案を作成する。
- ファイル作成の`Create`とは別ツールとして扱い、`content`は受け取らない。
- 対象パスにファイルまたはディレクトリが既に存在する場合は作成案を拒否する。
- 親ディレクトリが存在しない場合、MVPでは中間ディレクトリを暗黙に作らず作成案を拒否する。
- プレビューはdiffではなく、作成予定ディレクトリのワークスペース相対パスを表示する。
- ディレクトリ作成前にユーザー承認を必須にする。
- 1回のAI応答で複数のディレクトリ作成案を作成してよい。
- 複数の作成案がある場合も、Applyは1件ずつ行う。
- ワークスペース相対パスのいずれかのセグメントが`.`から始まるディレクトリは作成案作成またはApply時に拒否する。

Apply時の動作:

- 対象パスにファイルまたはディレクトリがまだ存在しないことを再確認する。
- 親ディレクトリが存在することを再確認する。
- 確認後にのみディレクトリを作成する。
- 作成案作成後に対象パスが作成されていた場合はconflictとして返す。
- 作成成功後、ファイルツリーを最新状態へ更新する。

### Glob

ワークスペース内のファイルとディレクトリのパス一覧を返す。

`Glob *`のような広い探索では、ファイルだけでなく空ディレクトリも確認できること。AIが保存先候補や既存ディレクトリ構成を把握するために使う。

想定実装:

- ファイル一覧は検索ストア境界のローカル実装で、可能な限り`ripgrep`の`rg --files`を使う。
- ディレクトリ一覧はNode.jsのファイルシステムAPIなどで補完してよい。
- glob条件は`rg`のオプションまたはサーバー側のフィルタリングで適用する。
- ワークスペース相対パスを返す。
- 返却件数は`Grep`や`Search`と同じく最大10件までとする。
- ファイルとディレクトリの両方を含めて安定した順序で返す。

### Grep

検索ストア境界のローカル実装として、`ripgrep`を使ってファイル本文を検索する。

想定実装:

- `rg`を使う。
- パス、行番号、該当行を返す。
- UIとモデルコンテキストを守るため、結果件数は最大10件にする。

### Search

自然文に近い検索要求を扱う高レベルなローカル検索ヘルパー。

MVP実装では以下を許容する。

- クエリから有用な検索トークンを抽出する。
- 1回以上の`rg`検索を実行する。
- 最大10件のランク付けしたパスとスニペットを返す。

実装は検索ストア境界のローカル実装として`ripgrep`を使う。

`Search`は`Grep`より高レベルな検索として扱う。自然文クエリから検索語を作り、複数の`rg`検索を組み合わせて候補を返す。

## 編集承認フロー

```text
ユーザー入力
  -> エージェントがEditを呼ぶ
  -> またはエージェントがCreateを呼ぶ
  -> またはエージェントがCreateDirectoryを呼ぶ
  -> サーバーが編集案または作成案を作成する
  -> チャットUIがdiffプレビューまたはディレクトリ作成プレビューを表示する
  -> ユーザーがApplyまたはRejectを選ぶ
  -> Apply時はconflict確認後にのみディスクへ書き込む
  -> エディターとファイル状態を更新する
```

Rejectされた編集案または作成案も、Reject済みの提案として会話履歴に残す。

## 会話履歴

会話履歴はJSONで保存する。

ワークスペースごとに複数会話を作成できるようにする。アクティブワークスペースを開いたときは、最新の会話を自動復元する。ユーザーは新しい会話を作成し、既存会話へ切り替えられる。

初期保存先:

```text
.data/
  conversations/
    {workspaceId}/
      {conversationId}.json
```

`.data`ディレクトリはアプリ管理用とし、既定ではファイルツリーや検索結果に含めない。

会話データの形:

```ts
type Conversation = {
  id: string;
  workspaceRoot: string;
  title: string;
  lastOpenedAt?: string;
  messages: ChatMessage[];
  editProposals: EditProposal[];
  createdAt: string;
  updatedAt: string;
};

type ChatMessage = {
  id: string;
  agentId?: string;
  role: "user" | "assistant" | "tool";
  content: string;
  toolName?: string;
  toolResult?: unknown;
  createdAt: string;
};

type EditProposal = {
  id: string;
  conversationId: string;
  path: string;
  oldText: string;
  newText: string;
  diff: string;
  status: "pending" | "applied" | "rejected" | "conflicted";
  createdAt: string;
  updatedAt: string;
};
```

## サーバーAPI

初期HTTP APIには以下を含める。

- `POST /api/workspace/select`
- `POST /api/workspace/template`
- `GET /api/workspace/current`
- `GET /api/files/tree`
- `GET /api/files/read?path=...`
- `PUT /api/files/write`
- `GET /api/llm/providers`
- `GET /api/llm/secrets`
- `PUT /api/llm/secrets/:providerId`
- `DELETE /api/llm/secrets/:providerId`
- `POST /api/chat/messages`
- `GET /api/chat/conversations`
- `GET /api/chat/conversations/:id`
- `POST /api/edits/:id/apply`
- `POST /api/edits/:id/reject`

チャット応答はストリーミングを優先する。MVPではServer-Sent Eventsで十分とする。

サーバー内部ではVercel AI SDKの`streamText`を使い、必要に応じて`fullStream`をSSEイベントへ変換する。UI側でAI SDK UI hooksを使う場合も、アプリ固有の編集案イベントを扱える形にする。

## バリデーションと安全性

- すべてのAPIリクエストをZodで検証する。
- すべてのツール呼び出しをZodで検証する。
- クライアントから渡されたパスを信用しない。
- 共有のワークスペースパスユーティリティを通してパスを解決する。
- パストラバーサルでワークスペース外へ出られないようにする。
- LLM APIキーはサーバー側だけで扱う。
- APIキー本文をクライアントへ返さない。
- 可能な範囲でログからシークレットを除外する。

## テスト

Vitestで以下をテストする。

- パス正規化とワークスペース外アクセス防止。
- テキスト/バイナリ判定。
- ツールスキーマ検証。
- LLMプロバイダープラグインの選択、モデル検証、APIキー不足エラー。
- LLMシークレットストアの環境変数優先、OSシークレットストア読み書き、未対応OSエラー、APIキー本文非露出。
- `AGENTS.md`の読み込み、サイズ上限、バイナリ拒否、system prompt合成、優先順位。
- `AgentSkill`の一覧取得、`UseSkill`による有効化、重複排除、system prompt合成、本文非保存、tool権限を拡張できないこと。
- `Read`、`Edit`、`Create`、`CreateDirectory`、`Glob`、`Grep`、`Search`サービスの挙動。
- 会話履歴の読み書き。

Playwrightで以下をテストする。

- ワークスペース選択の正常系またはモックされたフォールバック。
- ファイルツリーからエディターで開く流れ。
- エディター保存。
- チャットメッセージ表示。
- UIからのLLMプロバイダー・モデル選択。
- 設定ページからのLLM APIキー保存・削除と、保存後にAPIキー本文が再表示されないこと。
- 編集案のApply/Rejectフロー。

## 環境

必須:

- Bun
- `PATH`上で利用できる`rg`
- 選択中LLMプロバイダーに対応するAPIキー。環境変数またはOSシークレットストアで設定する。
- `ai`
- `@ai-sdk/deepseek`
- `@ai-sdk/openai`
- `@ai-sdk/google`
- `@ai-sdk/anthropic`

任意設定:

```text
SIMPLE_AI_AGENT_DATA_DIR=.data
SIMPLE_AI_AGENT_MAX_FILE_BYTES=1048576
SIMPLE_AI_AGENT_MAX_AGENTS_MD_BYTES=65536
SIMPLE_AI_AGENT_DEFAULT_PROVIDER=deepseek
SIMPLE_AI_AGENT_DEFAULT_MODEL=deepseek-v4-pro
SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL=https://api.deepseek.com
SIMPLE_AI_AGENT_OPENAI_BASE_URL=
SIMPLE_AI_AGENT_GEMINI_BASE_URL=
SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL=
```

LLMプロバイダーごとのAPIキー:

```text
DEEPSEEK_API_KEY=...
OPENAI_API_KEY=...
GOOGLE_GENERATIVE_AI_API_KEY=...
ANTHROPIC_API_KEY=...
```

使用するモデルは、サーバー側の既定設定またはUIからの許可済みモデル選択で変更できる。既定のメインエージェントモデルは`deepseek-v4-pro`。

macOSとWindowsでは、設定ページからAPIキーを保存した場合にOSの資格情報ストアを使う。環境変数で設定されたAPIキーはOS資格情報ストアより優先される。
