# ローカルプロジェクト内pluginからAgentSkillを追加できるようにする

- 要約: 組み込みSkillに加えて、ローカルプロジェクト内の信頼済みpluginから`AgentSkill`を登録できる`AgentSkillPlugin`基盤を追加する。
- 理由: 派生プロジェクトごとの作業手順やドメイン知識を、コア実装へ直書きせずpluginとして追加できるようにするため。
- 前提: `tasks/open/72-add-use-skill-agent-skills.md`のUseSkill方式が実装済みであること。`specs/simple-ai-agent-mvp.md`の`AgentSkillPlugin`仕様に従う。

## 仕様

- `AgentSkillPlugin`型を追加する。
- `AgentSkillPlugin.kind`は`"agent-skill"`とする。
- `AgentSkillPlugin`は少なくとも以下を持つ。
  - `id`
  - `displayName`
  - `createSkills(context)`
- `createSkills(context)`は`AgentSkill[]`を返す。
- pluginが返すSkillは、組み込みSkillと同じ検証を通す。
- 組み込みSkillとplugin Skillを合成するSkill registryを追加する。
- Skill IDは全Skillで一意にする。
- 組み込みSkillとplugin SkillのID衝突はエラーにする。
- 複数plugin間のSkill ID衝突もエラーにする。
- `ListSkills`は組み込みSkillと有効なplugin Skillを同じ一覧として返す。
- `UseSkill`は組み込みSkillとplugin Skillを同じ経路で検証・有効化する。
- plugin Skillはsystem promptへ合成する追加指示であり、tool権限追加や任意コード実行として扱わない。
- plugin Skillの`requiredTools`は権限拡張には使わない。`AgentProfile.activeTools`で許可済みのtoolだけをAI SDKへ渡す。
- `AgentSkillPluginContext`にはSkill生成に必要な最小限の情報だけを渡す。MVPでは`workspaceRoot`程度に留め、ファイル読み書きサービスや外部通信サービスは渡さない。
- plugin由来Skillであることを識別できるよう、registry内部では`pluginId`などの軽量メタデータを保持してよい。
- Skill本文全文は会話履歴へ保存しない。

## 対象外

- 外部npmパッケージからのplugin自動探索。
- ワークスペース内任意ファイルや`.skills/`からのSkill自動読み込み。
- pluginの有効/無効を切り替えるUI。
- plugin Skillからtoolを登録する仕組み。
- plugin実行のサンドボックス化、署名検証、marketplace。

## 実装方針

1. `AgentSkill`と`ListSkills` / `UseSkill`の既存実装、`AgentToolPlugin`の合成パターンを確認する。
2. 先にVitestを追加し、以下を検証する。
   - plugin Skillが`ListSkills`に表示される。
   - plugin Skillを`UseSkill`で有効化できる。
   - plugin Skillのinstructionが次ステップ以降のsystem promptへ入る。
   - 組み込みSkillとのID衝突でエラーになる。
   - 複数plugin間のID衝突でエラーになる。
   - plugin Skillの`requiredTools`でprofile外toolを有効化できない。
3. `AgentSkillPlugin` / `AgentSkillPluginContext`型を追加する。
4. 組み込みSkillと有効な`AgentSkillPlugin`由来Skillを合成するregistry生成関数を追加する。
5. `ListSkills` / `UseSkill`がregistryを参照するようにする。
6. `runAgentLoop`または周辺の実行オプションから、有効な`AgentSkillPlugin`を渡せるようにする。
7. 派生プロジェクトでSkill pluginを追加する方法をREADMEまたは関連ドキュメントに追記する。

## 完了条件

- `AgentSkillPlugin`と`AgentSkillPluginContext`の型が追加されている。
- Skill registryが組み込みSkillとplugin Skillを合成できる。
- Skill ID衝突が明確なエラーになる。
- `ListSkills`でplugin Skillが表示される。
- `UseSkill`でplugin Skillを有効化できる。
- plugin Skillのinstructionが次ステップ以降のsystem promptへ合成される。
- plugin Skillはtool権限、安全ルール、承認制編集、APIキー秘匿を緩和できない。
- Skill本文全文が会話履歴へ保存されない。
- 派生プロジェクトでSkill pluginを追加する手順がドキュメント化されている。
- 関連するVitestが追加・更新されている。
- `bun run test`が成功する。
- 仕様書と実装が矛盾していない。
- 完了時にこのタスクが`tasks/done/`へ移動され、関連変更がgit commitされている。
