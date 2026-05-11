import { describe, expect, it } from "vitest";
import { createModelProviderApiHandler } from "./modelProviderApi";

describe("model provider API", () => {
  it("returns allowed provider and model choices with availability reasons", async () => {
    const response = await createModelProviderApiHandler({
      config: {
        providers: {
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
      ],
    });
  });

  it("rejects unsupported methods", async () => {
    const response = await createModelProviderApiHandler()(
      new Request("http://localhost/api/llm/providers", { method: "POST" }),
    );

    expect(response.status).toBe(405);
  });
});
