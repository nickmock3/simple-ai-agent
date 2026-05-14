# AgentProfile・ツール権限・プロンプトを設定境界に集約する

- 要約: エージェントのsystem prompt、利用可能ツール、モデル設定、サブエージェント設定を、派生プロジェクトで差し替えやすい設定境界へ集約する。
- 理由: このプロジェクトを雛形として使う場合、用途ごとの差分はエディター本体ではなくエージェント定義に集中しやすいため、コード内に散らばったプロンプトやtool権限を追いやすくするため。
- 前提: `runAgentLoop`は共通実行関数のまま維持し、クライアント入力やAGENTS.mdから任意のsystem prompt追加、tool権限追加、sub-agent権限拡張ができない設計を守る。コア安全ルール、ワークスペース境界、承認制編集、APIキー秘匿は設定によって緩和できない。
- 仕様: `specs/simple-ai-agent-mvp.md`のAgentProfile、SpawnSubAgent、AgentToolPlugin、system prompt優先順に従う。

## 実装方針

1. 既存のAgentProfile定義、system prompt生成、toolセット生成、sub-agent profile定義、設定ページのツール管理UIを確認する。
2. 先に、profileごとの許可tool、未知tool拒否、サブエージェントへの`SpawnSubAgent`非付与、AGENTS.mdで権限が拡張されないことを検証するVitestを追加する。
3. AgentProfile定義を単一の設定境界へ集約する。形式は既存構成に合わせ、TypeScript定義またはJSON読み込みのどちらかを採用する。
4. system prompt本文をコード内に散らさず、profile定義または専用prompt定義に集約する。
5. `activeTools`からAI SDKへ渡す実toolセットを物理的に絞り込む処理を明確な関数に分離し、存在しないtool名はエラーにする。
6. メインエージェント、`read-only-sub-agent`、`workspace-search-sub-agent`の定義を同じ設定境界で扱う。
7. 派生プロジェクトでprofileを差し替える方法をREADMEまたは関連ドキュメントに追記する。

## 完了条件

- AgentProfile、system prompt、利用可能tool、sub-agent profileの定義場所が明確に集約されている。
- メインエージェントとサブエージェントが同じprofile読み込み・検証経路を使っている。
- `runAgentLoop`に特定profile専用の分岐が増えていない。
- `activeTools`に未知tool名が含まれる場合、黙って無視せずサーバー側で明確なエラーになる。
- サブエージェントには`Edit`、`Create`、`CreateDirectory`、`UpdatePlan`、`SpawnSubAgent`が渡らない。
- クライアント入力、チャット履歴、ワークスペース直下`AGENTS.md`から、system prompt優先順やtool権限を上書きできない。
- 既存の設定ページやチャット実行で、profile集約後も同じprovider/model選択が使える。
- 派生プロジェクトでprofileやpromptを変更する手順がREADMEまたは関連ドキュメントから分かる。
- 関連するVitestが成功している。
- `bun run test`が成功する。
