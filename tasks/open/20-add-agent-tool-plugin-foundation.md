# AgentToolPluginの基盤を追加する

- 要約: 組み込みAIツールはそのまま維持しつつ、信頼済みローカルコードから追加AIツールを注入できる`AgentToolPlugin`基盤を追加する。
- 理由: `Read`、`Grep`、`Search`、`Edit`などの基本ツールをコア機能として固定したまま、将来のGit、package.json、外部サービス連携などのツールを後から追加しやすくするため。
- 前提: 今回はツール追加用プラグインのみを対象とし、`kind`は`"agent-tool"`だけを扱う。実際の外部プラグイン追加やプラグイン探索UIは対象外とする。
- 次: 現在の`createAgentTools`、`runAgentLoop`、`AgentProfile.activeTools`、関連テストを確認し、コアツール生成とプラグインツール合成の境界を切る。

## 仕様

- 組み込みツール`Read`、`Glob`、`Grep`、`Search`、`Edit`、`Create`、`CreateDirectory`はコアツールとして維持する。
- コアツールは外部プラグインで上書きできない。
- `AgentToolPlugin`型を追加する。
- `AgentToolPlugin.kind`は`"agent-tool"`とする。
- `AgentToolPlugin`は`id`、`displayName`、`createTools(context)`を持つ。
- `createTools(context)`はAI SDKの`ToolSet`を返す。
- プラグインツールはAI SDKの`tool({ description, inputSchema, execute })`形式で定義される前提にする。
- プラグインツールの使い方は、原則として各toolの`description`に書く。
- プラグイン単位のsystem prompt追加は今回の必須要件にしない。
- プラグインに渡す`AgentToolPluginContext`には、`workspaceRoot`と既存の安全なサービス層を含める。
- `createAgentTools`は、コアツールと有効な`AgentToolPlugin`由来のツールを合成する。
- コアツール名とプラグインツール名が衝突した場合はエラーにする。
- 複数プラグイン間でツール名が衝突した場合もエラーにする。
- `runAgentLoop`から有効な`AgentToolPlugin`を渡せるようにする。
- `AgentProfile.activeTools`は、コアツール名に加えてプラグインツール名も扱えるようにする。
- `activeTools`に存在しないツール名が含まれる場合は、黙って無視せずエラーにする。
- コアの安全ルール、ワークスペース境界、AI編集承認制、APIキー秘匿は、プラグインによって緩和できない。

## 対象外

- 外部ディレクトリやnpmパッケージからの自動プラグイン探索。
- プラグインの有効/無効を切り替えるUI。
- 任意コード実行のサンドボックス化。
- `AgentPlugin`や`SkillPlugin`など、ツール以外のプラグイン種別。
- 実用的なサンプルプラグインの追加。ただしテスト用の最小プラグインは追加してよい。

## 完了条件

- `AgentToolPlugin`と`AgentToolPluginContext`の型が追加されている。
- コアツール生成処理が、プラグインツール合成処理と分離されている。
- `createAgentTools`に`AgentToolPlugin`を渡すと、返却される`ToolSet`にプラグインツールが含まれる。
- コアツール名と同名のプラグインツールを渡すとエラーになる。
- 複数プラグイン間で同名ツールを渡すとエラーになる。
- `runAgentLoop`から`AgentToolPlugin`を渡せる。
- プラグインツール名を`activeTools`として有効化できる。
- 存在しない`activeTools`が指定された場合、テストで検出できる形でエラーになる。
- 既存のコアツールの挙動は変わらない。
- 関連するVitestが追加・更新される。
- 仕様書と実装が矛盾していない。
