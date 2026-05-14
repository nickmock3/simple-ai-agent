# 雛形として再利用するためのセットアップ文書を整備する

- 要約: このプロジェクトを他のAIエージェント付きエディターの雛形として使うために、README、環境変数例、派生時の変更ポイントを整備する。
- 理由: 既存機能が揃ってきたため、別用途へ流用する際に必要な初期設定、起動、provider/APIキー設定、テンプレート、テスト手順を迷わず確認できるようにするため。
- 前提: 既存のBun、React + TanStack Start、Vercel AI SDK、LLM provider、OSシークレットストア、ワークスペーステンプレート、AGENTS.md読み込みの仕様を変更しない。APIキー本文をドキュメント例やサンプルファイルへ含めない。
- 仕様: `specs/simple-ai-agent-mvp.md`と`specs/development-workflow.md`に従う。

## 実装方針

1. 既存のREADME、package scripts、環境変数読み込み境界、LLM provider設定、テンプレート機能、テスト構成を確認する。
2. 先にドキュメント検証または軽量スモークテストが可能か確認し、可能ならREADME内のコマンドや`.env.example`の必須キーを検証するテストを追加する。テスト化が難しい場合は理由と手動確認項目をREADMEまたはタスク完了報告に明示する。
3. READMEに、雛形として使う場合のセットアップ手順を追加または整理する。
4. `.env.example`を最新のprovider/model、base URL、既定provider/modelの仕様と一致させる。
5. 派生プロジェクトで変更すべき箇所を一覧化する。少なくともアプリ名、既定テンプレート、AgentProfile、AgentToolPlugin、LLM provider/model候補、AGENTS.md初期文面、UI文言を含める。
6. 起動、テスト、APIキー設定、OSシークレットストア利用、ワークスペーステンプレート作成の導線をREADMEから辿れるようにする。
7. ドキュメント内で、APIキーをクライアント、localStorage、会話履歴、ワークスペース内ファイルへ保存しない既存制約を明記する。

## 完了条件

- READMEに、初回セットアップ、開発サーバー起動、テスト実行、LLM APIキー設定、ワークスペースを開く手順が記載されている。
- READMEに、このリポジトリを別のAIエージェント付きエディターへ派生させる際の変更ポイントが記載されている。
- `.env.example`が存在し、現在サポートするOpenAI、DeepSeek、Gemini、AnthropicのAPIキー、base URL、既定provider/modelの環境変数名と一致している。
- ドキュメントやサンプルに実APIキー、base URLの秘密値、個人環境固有の絶対パスが含まれていない。
- README内のコマンドが`package.json`のscriptsと矛盾していない。
- 仕様書とドキュメントのprovider/model名、テストコマンド、APIキー保存方針が矛盾していない。
- 追加した検証テストまたは手動確認手順が成功している。
- `bun run test`が成功する。
