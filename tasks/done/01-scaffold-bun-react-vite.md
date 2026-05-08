# Bun React Viteアプリを初期構築する

- 要約: Bun + TypeScript + React + Viteの初期プロジェクト構成を作る。
- 理由: リポジトリが空のため、実行可能なアプリケーションの土台が必要。
- 次: package scripts、Vite設定、TypeScript設定、Vercel AI SDK依存、vertical slice構成のディレクトリを追加する。

## 完了条件

- `bun install`が成功する。
- `bun run dev`でアプリが起動する。
- `bun run typecheck`が成功する。
- 初期`src/`構成が`specs/simple-ai-agent-mvp.md`の機能別構成に沿っている。
- AI関連の依存として`ai`と`@ai-sdk/openai`が追加されている。
