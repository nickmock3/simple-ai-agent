import { describe, expect, it } from "vitest";
import { createOpenAIModelProvider } from "./modelProvider";

describe("OpenAI model provider", () => {
  it("reads OPENAI_API_KEY and keeps OpenAI construction behind the provider boundary", () => {
    const calls: Array<{ apiKey: string }> = [];
    const provider = createOpenAIModelProvider({
      createOpenAIProvider: (settings) => {
        calls.push({ apiKey: settings.apiKey ?? "" });
        return ((modelId: string) => ({ modelId, provider: "test-openai" })) as never;
      },
      env: { OPENAI_API_KEY: "test-key" },
    });

    expect(provider.getLanguageModel("gpt-5.4-mini")).toMatchObject({
      modelId: "gpt-5.4-mini",
      provider: "test-openai",
    });
    expect(calls).toEqual([{ apiKey: "test-key" }]);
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
