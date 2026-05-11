import { describe, expect, it, vi } from "vitest";
import {
  createDeepSeekModelProvider,
  createGeminiModelProvider,
  createLlmModelProvider,
  createOpenAIModelProvider,
  defaultLlmProviderPlugins,
  listAvailableLlmProviders,
  resolveChatModelSelection,
} from "./modelProvider";

describe("DeepSeek model provider", () => {
  it("reads DEEPSEEK_API_KEY and configures the native DeepSeek provider", () => {
    const calls: Array<{ apiKey: string; baseURL?: string }> = [];
    const chatCalls: string[] = [];
    const provider = createDeepSeekModelProvider({
      createDeepSeekProvider: (settings) => {
        calls.push({
          apiKey: settings.apiKey ?? "",
          baseURL: settings.baseURL,
        });
        return {
          chat: (modelId: string) => {
            chatCalls.push(modelId);
            return { modelId, provider: "test-deepseek-native" };
          },
        } as never;
      },
      env: { DEEPSEEK_API_KEY: "test-key" },
    });

    expect(provider.getLanguageModel("deepseek-v4-pro")).toMatchObject({
      modelId: "deepseek-v4-pro",
      provider: "test-deepseek-native",
    });
    expect(calls).toEqual([
      { apiKey: "test-key", baseURL: "https://api.deepseek.com" },
    ]);
    expect(chatCalls).toEqual(["deepseek-v4-pro"]);
  });

  it("allows the DeepSeek base URL to be overridden", () => {
    const calls: Array<{ baseURL?: string }> = [];
    const provider = createDeepSeekModelProvider({
      createDeepSeekProvider: (settings) => {
        calls.push({ baseURL: settings.baseURL });
        return { chat: (modelId: string) => ({ modelId }) } as never;
      },
      env: {
        DEEPSEEK_API_KEY: "test-key",
        SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL: "https://example.test/deepseek",
      },
    });

    provider.getLanguageModel("deepseek-v4-pro");

    expect(calls).toEqual([{ baseURL: "https://example.test/deepseek" }]);
  });

  it("fails clearly when DEEPSEEK_API_KEY is missing", () => {
    const provider = createDeepSeekModelProvider({
      createDeepSeekProvider: () => {
        throw new Error("should not create provider");
      },
      env: {},
    });

    expect(() => provider.getLanguageModel("deepseek-v4-pro")).toThrow(/DEEPSEEK_API_KEY/);
  });
});

describe("OpenAI model provider", () => {
  it("reads OPENAI_API_KEY and configures the native OpenAI provider with base URL override", () => {
    const calls: Array<{ apiKey: string; baseURL?: string }> = [];
    const provider = createOpenAIModelProvider({
      createOpenAIProvider: (settings) => {
        calls.push({
          apiKey: settings.apiKey ?? "",
          baseURL: settings.baseURL,
        });
        return ((modelId: string) => ({ modelId, provider: "test-openai" })) as never;
      },
      env: {
        OPENAI_API_KEY: "openai-key",
        SIMPLE_AI_AGENT_OPENAI_BASE_URL: "https://example.test/openai",
      },
    });

    expect(provider.getLanguageModel("gpt-5.4-mini")).toMatchObject({
      modelId: "gpt-5.4-mini",
      provider: "test-openai",
    });
    expect(calls).toEqual([
      { apiKey: "openai-key", baseURL: "https://example.test/openai" },
    ]);
  });

  it("fails clearly when OPENAI_API_KEY is missing", () => {
    const provider = createOpenAIModelProvider({
      createOpenAIProvider: () => {
        throw new Error("should not create provider");
      },
      env: {},
    });

    expect(() => provider.getLanguageModel("gpt-5.4-mini")).toThrow(/OPENAI_API_KEY/);
  });
});

describe("Gemini model provider", () => {
  it("reads GOOGLE_GENERATIVE_AI_API_KEY and configures the native Google provider with base URL override", () => {
    const calls: Array<{ apiKey: string; baseURL?: string }> = [];
    const provider = createGeminiModelProvider({
      createGoogleProvider: (settings) => {
        calls.push({
          apiKey: settings.apiKey ?? "",
          baseURL: settings.baseURL,
        });
        return ((modelId: string) => ({ modelId, provider: "test-google" })) as never;
      },
      env: {
        GOOGLE_GENERATIVE_AI_API_KEY: "google-key",
        SIMPLE_AI_AGENT_GEMINI_BASE_URL: "https://example.test/gemini",
      },
    });

    expect(provider.getLanguageModel("gemini-3.1-flash-lite")).toMatchObject({
      modelId: "gemini-3.1-flash-lite",
      provider: "test-google",
    });
    expect(calls).toEqual([
      { apiKey: "google-key", baseURL: "https://example.test/gemini" },
    ]);
  });

  it("fails clearly when GOOGLE_GENERATIVE_AI_API_KEY is missing", () => {
    const provider = createGeminiModelProvider({
      createGoogleProvider: () => {
        throw new Error("should not create provider");
      },
      env: {},
    });

    expect(() => provider.getLanguageModel("gemini-3.1-flash-lite")).toThrow(
      /GOOGLE_GENERATIVE_AI_API_KEY/,
    );
  });
});

describe("LLM provider registry", () => {
  it("registers the supported providers and models", () => {
    expect(defaultLlmProviderPlugins.map((plugin) => plugin.id)).toEqual([
      "deepseek",
      "openai",
      "gemini",
    ]);
    expect(defaultLlmProviderPlugins.flatMap((plugin) => plugin.models.map((model) => model.id))).toEqual([
      "deepseek-v4-pro",
      "gpt-5.4-mini",
      "gemini-3.1-flash-lite",
    ]);
  });

  it("uses deepseek/deepseek-v4-pro when no selection or default env is provided", () => {
    expect(resolveChatModelSelection({ env: {} })).toEqual({
      modelId: "deepseek-v4-pro",
      providerId: "deepseek",
    });
  });

  it("allows the default provider and model to be changed by server env", () => {
    expect(resolveChatModelSelection({
      env: {
        SIMPLE_AI_AGENT_DEFAULT_MODEL: "gpt-5.4-mini",
        SIMPLE_AI_AGENT_DEFAULT_PROVIDER: "openai",
      },
    })).toEqual({
      modelId: "gpt-5.4-mini",
      providerId: "openai",
    });
  });

  it("rejects unknown providers, unknown models, and non-tool models", () => {
    expect(() =>
      resolveChatModelSelection({
        requestedSelection: { modelId: "deepseek-v4-pro", providerId: "unknown" },
      }),
    ).toThrow(/Unknown LLM provider/);

    expect(() =>
      resolveChatModelSelection({
        requestedSelection: { modelId: "not-a-model", providerId: "deepseek" },
      }),
    ).toThrow(/Unknown model/);

    expect(() =>
      resolveChatModelSelection({
        plugins: [
          {
            createModel: vi.fn() as never,
            displayName: "Local",
            envKey: "LOCAL_API_KEY",
            id: "local" as never,
            kind: "llm-provider",
            models: [{ displayName: "Local Text", id: "local-text", supportsTools: false }],
          },
        ],
        requestedSelection: { modelId: "local-text", providerId: "local" as never },
        requireTools: true,
      }),
    ).toThrow(/does not support tools/);
  });

  it("creates a selected ModelProvider without exposing secrets in the selected metadata", () => {
    const createModel = vi.fn((modelId: string) => ({ modelId })) as never;
    const selected = resolveChatModelSelection({
      plugins: [
        {
          createModel,
          displayName: "Test",
          envKey: "TEST_API_KEY",
          id: "test" as never,
          kind: "llm-provider",
          models: [{ displayName: "Test Model", id: "test-model", supportsTools: true }],
        },
      ],
      requestedSelection: { modelId: "test-model", providerId: "test" as never },
    });
    const provider = createLlmModelProvider(selected);

    expect(provider.getLanguageModel("test-model")).toEqual({ modelId: "test-model" });
    expect(createModel).toHaveBeenCalledWith("test-model");
    expect(JSON.stringify(selected)).not.toContain("TEST_API_KEY");
  });

  it("lists provider models with API-key availability without exposing secrets", () => {
    const providers = listAvailableLlmProviders({
      env: {
        DEEPSEEK_API_KEY: "deepseek-secret",
        OPENAI_API_KEY: "",
      },
      requireTools: true,
    });

    expect(providers).toEqual([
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
        ],
      },
    ]);
    expect(JSON.stringify(providers)).not.toContain("deepseek-secret");
    expect(JSON.stringify(providers)).not.toContain("DEEPSEEK_API_KEY");
  });
});
