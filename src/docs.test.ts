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

    expect(readme).toContain("Do not use `bun test`");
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
      "Opening a Workspace",
      "LLM Provider Setup",
      "Workspace Templates",
      "AGENTS.md",
      "Deriving Another AI Editor",
      "API keys are used only on the server side",
      "API keys are not stored in `localStorage`",
      "API keys should not be written into conversation history, workspace files, workspace templates, or documentation examples",
    ]) {
      expect(readme).toContain(requiredPhrase);
    }

    expect(combinedDocs).not.toMatch(/sk-[A-Za-z0-9_-]{12,}/);
    expect(combinedDocs).not.toContain("/Users/");
    expect(combinedDocs).not.toContain("C:\\Users\\");
  });
});
