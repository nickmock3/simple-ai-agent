import { describe, expect, it } from "vitest";
import { createDeepSeekModelProvider } from "./modelProvider";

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
