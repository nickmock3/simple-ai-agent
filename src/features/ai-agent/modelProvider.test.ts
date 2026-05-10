import { describe, expect, it, vi } from "vitest";
import { createDeepSeekModelProvider } from "./modelProvider";

describe("DeepSeek model provider", () => {
  it("reads DEEPSEEK_API_KEY and configures the OpenAI-compatible DeepSeek chat endpoint", () => {
    const calls: Array<{ apiKey: string; baseURL?: string; hasFetch: boolean; name?: string }> = [];
    const chatCalls: string[] = [];
    const provider = createDeepSeekModelProvider({
      createOpenAIProvider: (settings) => {
        calls.push({
          apiKey: settings.apiKey ?? "",
          baseURL: settings.baseURL,
          hasFetch: typeof settings.fetch === "function",
          name: settings.name,
        });
        return {
          chat: (modelId: string) => {
            chatCalls.push(modelId);
            return { modelId, provider: "test-deepseek-chat" };
          },
        } as never;
      },
      env: { DEEPSEEK_API_KEY: "test-key" },
    });

    expect(provider.getLanguageModel("deepseek-v4-pro")).toMatchObject({
      modelId: "deepseek-v4-pro",
      provider: "test-deepseek-chat",
    });
    expect(calls).toEqual([
      { apiKey: "test-key", baseURL: "https://api.deepseek.com", hasFetch: true, name: "deepseek" },
    ]);
    expect(chatCalls).toEqual(["deepseek-v4-pro"]);
  });

  it("disables DeepSeek thinking mode for OpenAI-compatible tool loops", async () => {
    const baseFetch = vi.fn(async () => new Response("{}"));
    let deepSeekFetch: typeof globalThis.fetch | undefined;
    const provider = createDeepSeekModelProvider({
      createOpenAIProvider: (settings) => {
        deepSeekFetch = settings.fetch;
        return { chat: (modelId: string) => ({ modelId }) } as never;
      },
      env: { DEEPSEEK_API_KEY: "test-key" },
      fetch: baseFetch,
    });
    provider.getLanguageModel("deepseek-v4-pro");

    const response = await deepSeekFetch?.("https://api.deepseek.com/chat/completions", {
      body: JSON.stringify({ messages: [], model: "deepseek-v4-pro" }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

    expect(response?.status).toBe(200);
    expect(baseFetch).toHaveBeenCalledWith(
      "https://api.deepseek.com/chat/completions",
      expect.objectContaining({
        body: JSON.stringify({
          messages: [],
          model: "deepseek-v4-pro",
          thinking: { type: "disabled" },
        }),
      }),
    );
  });

  it("does not rewrite non-chat DeepSeek requests", async () => {
    const baseFetch = vi.fn(async () => new Response("{}"));
    let deepSeekFetch: typeof globalThis.fetch | undefined;
    const provider = createDeepSeekModelProvider({
      createOpenAIProvider: (settings) => {
        deepSeekFetch = settings.fetch;
        return { chat: (modelId: string) => ({ modelId }) } as never;
      },
      env: { DEEPSEEK_API_KEY: "test-key" },
      fetch: baseFetch,
    });
    provider.getLanguageModel("deepseek-v4-pro");

    await deepSeekFetch?.("https://api.deepseek.com/models", {
      body: JSON.stringify({ untouched: true }),
      method: "POST",
    });

    expect(baseFetch).toHaveBeenCalledWith("https://api.deepseek.com/models", {
      body: JSON.stringify({ untouched: true }),
      method: "POST",
    });
  });

  it("allows the DeepSeek base URL to be overridden", () => {
    const calls: Array<{ baseURL?: string }> = [];
    const provider = createDeepSeekModelProvider({
      createOpenAIProvider: (settings) => {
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
      createOpenAIProvider: () => {
        throw new Error("should not create provider");
      },
      env: {},
    });

    expect(() => provider.getLanguageModel("deepseek-v4-pro")).toThrow(/DEEPSEEK_API_KEY/);
  });
});
