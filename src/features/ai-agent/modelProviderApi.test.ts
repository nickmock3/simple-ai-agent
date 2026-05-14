import { describe, expect, it } from "vitest";
import { createModelProviderApiHandler } from "./modelProviderApi";
import { createLlmSecretStore, type SystemCredentialAdapter } from "./llmSecretStore";

function memoryAdapter(initial: Record<string, string> = {}): SystemCredentialAdapter {
  const values = new Map(Object.entries(initial));

  return {
    async deletePassword(_service, account) {
      values.delete(account);
    },
    async getPassword(_service, account) {
      return values.get(account) ?? null;
    },
    async setPassword(_service, account, password) {
      values.set(account, password);
    },
  };
}

describe("model provider API", () => {
  it("returns allowed provider and model choices with availability reasons", async () => {
    const response = await createModelProviderApiHandler({
      config: {
        providers: {
          anthropic: {},
          deepseek: { apiKey: "deepseek-secret" },
          gemini: {},
          openai: {},
        },
      },
    })(new Request("http://localhost/api/llm/providers"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      providers: [
        {
          displayName: "DeepSeek",
          id: "deepseek",
          models: [
            {
              available: true,
              displayName: "DeepSeek V4 Pro",
              id: "deepseek-v4-pro",
              supportsTools: true,
            },
            {
              available: true,
              displayName: "DeepSeek V4 Flash",
              id: "deepseek-v4-flash",
              supportsTools: true,
            },
          ],
        },
        {
          displayName: "OpenAI",
          id: "openai",
          models: [
            {
              available: false,
              displayName: "GPT 5.4 Mini",
              id: "gpt-5.4-mini",
              supportsTools: true,
              unavailableReason: "OpenAI のAPIキーが未設定です。",
            },
            {
              available: false,
              displayName: "GPT 5.5",
              id: "gpt-5.5",
              supportsTools: true,
              unavailableReason: "OpenAI のAPIキーが未設定です。",
            },
          ],
        },
        {
          displayName: "Gemini",
          id: "gemini",
          models: [
            {
              available: false,
              displayName: "Gemini 3.1 Flash Lite",
              id: "gemini-3.1-flash-lite",
              supportsTools: true,
              unavailableReason: "Gemini のAPIキーが未設定です。",
            },
            {
              available: false,
              displayName: "Gemini 3.1 Pro",
              id: "gemini-3.1-pro",
              supportsTools: true,
              unavailableReason: "Gemini のAPIキーが未設定です。",
            },
            {
              available: false,
              displayName: "Gemini 3.1 Flash",
              id: "gemini-3.1-flash",
              supportsTools: true,
              unavailableReason: "Gemini のAPIキーが未設定です。",
            },
          ],
        },
        {
          displayName: "Anthropic",
          id: "anthropic",
          models: [
            {
              available: false,
              displayName: "Claude Sonnet 4.6",
              id: "claude-sonnet-4-6",
              supportsTools: true,
              unavailableReason: "Anthropic のAPIキーが未設定です。",
            },
            {
              available: false,
              displayName: "Claude Opus 4.7",
              id: "claude-opus-4-7",
              supportsTools: true,
              unavailableReason: "Anthropic のAPIキーが未設定です。",
            },
            {
              available: false,
              displayName: "Claude Haiku 4.5",
              id: "claude-haiku-4-5",
              supportsTools: true,
              unavailableReason: "Anthropic のAPIキーが未設定です。",
            },
          ],
        },
      ],
    });
  });

  it("rejects unsupported methods", async () => {
    const response = await createModelProviderApiHandler()(
      new Request("http://localhost/api/llm/providers", { method: "POST" }),
    );

    expect(response.status).toBe(405);
  });

  it("marks models available when the API key comes from the system secret store", async () => {
    const response = await createModelProviderApiHandler({
      config: {
        providers: {
          anthropic: {},
          deepseek: {},
          gemini: {},
          openai: {},
        },
      },
      secretStore: createLlmSecretStore({
        adapter: memoryAdapter({ "simple-ai-agent/openai": "openai-system-secret" }),
        env: {},
      }),
    })(new Request("http://localhost/api/llm/providers"));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.providers.find((provider: { id: string }) => provider.id === "openai")).toEqual({
      displayName: "OpenAI",
      id: "openai",
      models: [
        {
          available: true,
          displayName: "GPT 5.4 Mini",
          id: "gpt-5.4-mini",
          supportsTools: true,
        },
        {
          available: true,
          displayName: "GPT 5.5",
          id: "gpt-5.5",
          supportsTools: true,
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("openai-system-secret");
  });

  it("marks Anthropic available when the API key comes from the system secret store", async () => {
    const response = await createModelProviderApiHandler({
      config: {
        providers: {
          anthropic: {},
          deepseek: {},
          gemini: {},
          openai: {},
        },
      },
      secretStore: createLlmSecretStore({
        adapter: memoryAdapter({ "simple-ai-agent/anthropic": "anthropic-system-secret" }),
        env: {},
      }),
    })(new Request("http://localhost/api/llm/providers"));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.providers.find((provider: { id: string }) => provider.id === "anthropic")).toEqual({
      displayName: "Anthropic",
      id: "anthropic",
      models: [
        {
          available: true,
          displayName: "Claude Sonnet 4.6",
          id: "claude-sonnet-4-6",
          supportsTools: true,
        },
        {
          available: true,
          displayName: "Claude Opus 4.7",
          id: "claude-opus-4-7",
          supportsTools: true,
        },
        {
          available: true,
          displayName: "Claude Haiku 4.5",
          id: "claude-haiku-4-5",
          supportsTools: true,
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("anthropic-system-secret");
  });
});
