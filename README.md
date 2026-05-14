# Simple AI Agent

Local text workspace editor with a three-pane UI: file tree, CodeMirror editor, and AI chat. It is built with Bun, React, TanStack Start, Vercel AI SDK, provider plugins, OS-backed LLM secret storage, and reusable workspace templates.

This repository is intended to work both as an app and as a starting template for another AI-assisted editor.

## Initial Setup

Requirements:

- Bun
- local `rg` / ripgrep
- macOS or Windows if you want to save LLM API keys through the settings UI

Install dependencies:

```sh
bun install
```

Create local environment settings when you want environment-based API keys or non-default model settings:

```sh
cp .env.example .env.local
```

Keep `.env.local` private. Do not put real API keys in README, `.env.example`, workspace files, templates, conversation history, or browser storage.

## Development

Start the development server:

```sh
bun run dev
```

Run the full Vitest suite:

```sh
bun run test
```

Run browser end-to-end tests:

```sh
bun run test:e2e
```

Run TypeScript checking:

```sh
bun run typecheck
```

Use `bun run test` for unit and integration tests. Do not use `bun test`, because it bypasses this project's Vitest configuration.

## Opening a Workspace

1. Start the dev server with `bun run dev`.
2. Open the app in the browser.
3. Use the editor page workspace control to open an existing local folder, or create a new workspace.
4. For a new workspace, choose either an empty workspace or a workspace template.

The built-in workspace template creates:

- `AGENTS.md`
- `notes/`
- `tasks/`
- `tasks/open/`
- `tasks/done/`

Existing workspaces are opened as-is. Templates are applied only when explicitly selected for a new workspace.

## LLM Provider Setup

The app supports these provider IDs and model IDs:

- `deepseek`: `deepseek-v4-pro`, `deepseek-v4-flash`
- `openai`: `gpt-5.4-mini`, `gpt-5.5`
- `gemini`: `gemini-3.1-flash-lite`, `gemini-3.1-pro`, `gemini-3.1-flash`
- `anthropic`: `claude-sonnet-4-6`, `claude-opus-4-7`, `claude-haiku-4-5`

API key environment variables:

- `DEEPSEEK_API_KEY`
- `OPENAI_API_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`
- `ANTHROPIC_API_KEY`

Optional base URL overrides:

- `SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL`
- `SIMPLE_AI_AGENT_OPENAI_BASE_URL`
- `SIMPLE_AI_AGENT_GEMINI_BASE_URL`
- `SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL`

Optional default selection:

- `SIMPLE_AI_AGENT_DEFAULT_PROVIDER`
- `SIMPLE_AI_AGENT_DEFAULT_MODEL`

If no default is configured, the app defaults to `deepseek` / `deepseek-v4-pro`.

API key resolution order:

1. Environment variables
2. OS secret store
3. Missing

The settings page can save provider keys to the OS secret store on macOS Keychain or Windows Credential Manager. Linux OS secret storage is not supported in the MVP. When an API key is supplied by environment variable, the settings page can show its configured status but cannot update or delete it.

Security constraints:

- API keys are used only on the server side.
- API keys are not sent to the client as plain text.
- API keys are not stored in `localStorage`.
- API keys should not be written into conversation history, workspace files, workspace templates, or documentation examples.

## Workspace Templates

Open the template management page at `/templates` from the app sidebar. You can create user-defined templates for new workspaces.

Template rules:

- A template may create root-level directories.
- A template may create text files at the workspace root or one level under a template directory.
- Directory paths must be one segment.
- File paths must be at most two segments.
- Hidden path segments beginning with `.` are rejected.
- NULL bytes in template file content are rejected.
- Existing files are not overwritten by template application.

Template definitions are stored as app metadata, not inside the active workspace.

## AGENTS.md

If the opened workspace contains an `AGENTS.md` at its root, the server loads it as additional agent instructions. The maximum read size is controlled by `SIMPLE_AI_AGENT_MAX_AGENTS_MD_BYTES`; the default is 65536 bytes.

The built-in new-workspace template includes a starter `AGENTS.md`, but existing workspaces are not modified automatically.

## Deriving Another AI Editor

When reusing this repository as a template for another AI-assisted editor, review these change points:

- App name and package metadata: `package.json`, page titles, and visible UI strings.
- Built-in workspace template: `src/features/workspace/workspaceTemplateStore.ts`.
- Starter `AGENTS.md` wording: the built-in template content in `workspaceTemplateStore.ts`.
- Agent profiles: `src/features/ai-agent/agentProfiles.ts`.
- Agent tool surface and plugin tools: `src/features/ai-agent/agentTools.ts`.
- LLM provider and model candidates: `src/features/ai-agent/modelProvider.ts`.
- Environment variable loading boundary: `src/features/ai-agent/runtimeEnv.ts`.
- LLM secret storage service name and provider accounts: `src/features/ai-agent/llmSecretStore.ts`.
- Workspace file and search boundaries: `src/features/workspace/workspaceFileStore.ts` and `src/features/workspace/workspaceSearchStore.ts`.
- UI wording and app flows: `src/app/`, `src/features/`, and `src/routes/`.
- Tests for any changed behavior: nearby `*.test.ts` / `*.test.tsx` files and `e2e/`.

Keep the existing safety model unless the derived product intentionally changes it: validate client inputs with Zod, normalize workspace-relative paths on the server, keep AI edits approval-based, keep provider secrets server-side, and enforce result limits for file tree and search tools.
