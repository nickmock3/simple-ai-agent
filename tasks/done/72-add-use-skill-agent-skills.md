# UseSkill方式のAgentSkill基盤を追加する

- 要約: エージェントが必要に応じて`UseSkill`ツールで組み込みSkillを有効化し、次のAI SDKステップ以降のsystem promptへSkill指示を合成できるようにする。
- 理由: Skillsを毎回routerで事前判定するのではなく、必要なときだけエージェント自身が読み込める仕組みにすることで、不要時の追加LLM呼び出しを避けつつ専門的な作業手順を追加できるようにするため。
- 前提: `specs/simple-ai-agent-mvp.md`の`AgentSkill`、`ListSkills`、`UseSkill`仕様に従う。Skillはtool権限追加や任意コード実行ではなく、信頼済みローカル定義の追加指示として扱う。

## 仕様

- `AgentSkill`型を追加する。
- MVPではサーバー側固定の組み込みSkillだけを扱う。
- Skill定義は、派生プロジェクトで差し替えやすい設定境界へ集約する。
- `AgentSkill`は少なくとも以下を持つ。
  - `id`
  - `displayName`
  - `description`
  - `instruction`
  - 任意の`triggerHints`
  - 任意の`requiredTools`
- `ListSkills`ツールを追加する。
- `ListSkills`はSkill選択に必要なメタデータだけを返し、`instruction`全文は返さない。
- `UseSkill`ツールを追加する。
- `UseSkill`は`skillId`をZodで検証し、存在する組み込みSkillだけを有効化する。
- `UseSkill`実行後、同じチャットリクエスト内の次のAI SDKステップ以降で、有効化済みSkillの`instruction`をsystem promptへ合成する。
- 同じSkillが複数回指定されても、system promptへ重複追加しない。
- Skillの`requiredTools`は権限拡張には使わない。`AgentProfile.activeTools`で許可されたtoolだけをAI SDKへ渡す。
- メインエージェントには`ListSkills`と`UseSkill`を渡す。
- サブエージェントにはMVPでは`ListSkills`と`UseSkill`を渡さない。
- Skillの内容は、アプリ固定の安全ルール、ワークスペース境界、承認制編集、APIキー秘匿、tool権限、サブエージェント制限を緩和できない。
- Skill有効化イベントはチャットペインのtool activityとして簡潔に表示できるようにする。
- 会話履歴にはSkill本文全文を保存しない。保存する場合は`skillId`、表示名、有効化時刻などの軽量メタデータに留める。

## 対象外

- LLM routerによる毎回のSkill事前判定。
- ワークスペース内`.skills/`や外部パッケージからのSkill自動探索。
- Skillから任意コードや追加toolを登録する仕組み。
- Skill有効/無効を切り替える設定UI。
- Skill marketplace、署名検証、サンドボックス化。

## 実装方針

1. 既存の`AgentProfile`、`createAgentTools`、`runAgentLoop`、system prompt合成処理、tool activity表示を確認する。
2. 先にVitestを追加し、以下を検証する。
   - `ListSkills`が`instruction`全文を返さない。
   - `UseSkill`が存在するSkillだけを有効化する。
   - `UseSkill`後の次ステップでSkill指示がsystem promptへ入る。
   - 同じSkillを複数回有効化しても重複しない。
   - Skillの`requiredTools`でprofile外toolを有効化できない。
   - サブエージェントprofileには`ListSkills` / `UseSkill`が渡らない。
3. `AgentSkill`定義と組み込みSkill一覧を追加する。最初の組み込みSkillはテストしやすい最小のものに留めてよい。
4. `ListSkills` / `UseSkill`をAI SDKの`tool({ description, inputSchema, execute })`形式で実装する。
5. `runAgentLoop`のチャットリクエスト単位実行状態に`activeSkillIds`を持たせ、AI SDKの次ステップ以降でsystem promptを再合成できるようにする。
6. `AgentProfile.activeTools`へ`ListSkills` / `UseSkill`を追加し、メインエージェントだけで有効化する。
7. tool activityのラベル生成に`ListSkills` / `UseSkill`を追加する。
8. 仕様書と実装が矛盾していないことを確認する。

## 完了条件

- `AgentSkill`型と組み込みSkill設定境界が追加されている。
- `ListSkills`ツールがSkillメタデータだけを返す。
- `UseSkill`ツールがSkillを有効化し、同じチャットリクエスト内の次のAI SDKステップ以降でsystem promptへ反映される。
- Skill有効化は重複排除される。
- Skillはtool権限、安全ルール、承認制編集、APIキー秘匿を緩和できない。
- メインエージェントだけが`ListSkills` / `UseSkill`を使える。
- サブエージェントには`ListSkills` / `UseSkill`が渡らない。
- Skill本文全文が会話履歴へ保存されない。
- Skill有効化がチャットUIのtool activityで分かる。
- 関連するVitestが追加・更新されている。
- `bun run test`が成功する。
- 仕様書と実装が矛盾していない。
- 完了時にこのタスクが`tasks/done/`へ移動され、関連変更がgit commitされている。
