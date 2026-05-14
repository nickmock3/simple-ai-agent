import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { createLlmProviderPlugins } from "./features/ai-agent/modelProvider";

async function readText(path: string): Promise<string> {
  return readFile(path, "utf8");
}

function envKeysFromExample(envExample: string): Set<string> {
  return new Set(
    envExample
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => line.split("=", 1)[0]),
  );
}

describe("repository documentation", () => {
  it("documents package scripts with matching commands", async () => {
    const [readme, packageJsonText] = await Promise.all([
      readText("README.md"),
      readText("package.json"),
    ]);
    const packageJson = JSON.parse(packageJsonText) as { scripts: Record<string, string> };

    for (const scriptName of Object.keys(packageJson.scripts)) {
      expect(readme).toContain(`bun run ${scriptName}`);
    }

    expect(readme).toContain("`bun test` はこのプロジェクトのVitest設定を通らないため使いません");
  });

  it("keeps .env.example aligned with supported provider environment keys", async () => {
    const [readme, envExample] = await Promise.all([
      readText("README.md"),
      readText(".env.example"),
    ]);
    const envKeys = envKeysFromExample(envExample);
    const providers = createLlmProviderPlugins({
      config: {
        providers: {
          anthropic: {},
          deepseek: {},
          gemini: {},
          openai: {},
        },
      },
    });

    for (const provider of providers) {
      expect(envKeys).toContain(provider.envKey);
      expect(readme).toContain(provider.envKey);

      for (const model of provider.models) {
        expect(readme).toContain(model.id);
      }
    }

    expect(envKeys).toEqual(
      new Set([
        "ANTHROPIC_API_KEY",
        "DEEPSEEK_API_KEY",
        "GOOGLE_GENERATIVE_AI_API_KEY",
        "OPENAI_API_KEY",
        "SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL",
        "SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL",
        "SIMPLE_AI_AGENT_DEFAULT_MODEL",
        "SIMPLE_AI_AGENT_DEFAULT_PROVIDER",
        "SIMPLE_AI_AGENT_GEMINI_BASE_URL",
        "SIMPLE_AI_AGENT_MAX_AGENTS_MD_BYTES",
        "SIMPLE_AI_AGENT_OPENAI_BASE_URL",
      ]),
    );
  });

  it("documents template reuse and secret handling constraints without private examples", async () => {
    const [readme, envExample] = await Promise.all([
      readText("README.md"),
      readText(".env.example"),
    ]);
    const combinedDocs = `${readme}\n${envExample}`;

    for (const requiredPhrase of [
      "ワークスペースを開く",
      "LLM Provider設定",
      "ワークスペーステンプレート",
      "AGENTS.md",
      "別のAIエディターへ派生させる場合",
      "APIキーはサーバー側だけで扱います",
      "APIキーを `localStorage` へ保存しません",
      "APIキーを会話履歴、ワークスペース内ファイル、ワークスペーステンプレート、ドキュメント例へ書き込まないでください",
    ]) {
      expect(readme).toContain(requiredPhrase);
    }

    expect(combinedDocs).not.toMatch(/sk-[A-Za-z0-9_-]{12,}/);
    expect(combinedDocs).not.toContain("/Users/");
    expect(combinedDocs).not.toContain("C:\\Users\\");
  });

  it("documents architecture boundaries for derived projects", async () => {
    const [readme, architecture] = await Promise.all([
      readText("README.md"),
      readText("docs/architecture.md"),
    ]);

    expect(readme).toContain("docs/architecture.md");

    for (const requiredPhrase of [
      "全体構成",
      "ワークスペースとファイルストア境界",
      "検索ストア境界",
      "LLM providerとAPIキー管理",
      "AgentProfileとsystem prompt優先順",
      "AgentSkillPlugin",
      "AgentToolPlugin",
      "AI編集承認フロー",
      "UIルーティングと主要ページ",
      "派生プロジェクトで変更しやすい箇所",
      "変更時に壊してはいけない安全制約",
      "src/features/workspace/workspaceFileStore.ts",
      "src/features/workspace/workspaceSearchStore.ts",
      "src/features/ai-agent/modelProvider.ts",
      "src/features/ai-agent/agentProfiles.ts",
      "src/features/ai-agent/agentTools.ts",
      "src/features/ai-chat/editProposalService.ts",
      "AGENTS.mdでは安全ルールやtool権限を緩和できません",
      "APIキー本文をクライアント、localStorage、会話履歴、ワークスペース内ファイルへ保存しません",
      "bun run test",
    ]) {
      expect(architecture).toContain(requiredPhrase);
    }

    expect(architecture).toContain("```mermaid");
  });
});
