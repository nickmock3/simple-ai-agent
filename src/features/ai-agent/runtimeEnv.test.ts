import { describe, expect, it } from "vitest";
import {
  parseMaxAgentsMdBytes,
  readLlmProviderConfig,
  readWorkspaceInstructionsConfig,
} from "./runtimeEnv";

describe("runtime env config", () => {
  it("reads LLM provider config without exposing unrelated env values", () => {
    expect(
      readLlmProviderConfig({
        ANTHROPIC_API_KEY: "anthropic-secret",
        DEEPSEEK_API_KEY: "deepseek-secret",
        GOOGLE_GENERATIVE_AI_API_KEY: "google-secret",
        OPENAI_API_KEY: "openai-secret",
        SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL: "https://example.test/anthropic",
        SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL: "https://example.test/deepseek",
        SIMPLE_AI_AGENT_DEFAULT_MODEL: "gpt-5.4-mini",
        SIMPLE_AI_AGENT_DEFAULT_PROVIDER: "openai",
        SIMPLE_AI_AGENT_GEMINI_BASE_URL: "https://example.test/gemini",
        SIMPLE_AI_AGENT_OPENAI_BASE_URL: "https://example.test/openai",
        SHOULD_NOT_LEAK: "ignored",
      }),
    ).toEqual({
      defaultModelId: "gpt-5.4-mini",
      defaultProviderId: "openai",
      providers: {
        anthropic: {
          apiKey: "anthropic-secret",
          baseURL: "https://example.test/anthropic",
        },
        deepseek: {
          apiKey: "deepseek-secret",
          baseURL: "https://example.test/deepseek",
        },
        gemini: {
          apiKey: "google-secret",
          baseURL: "https://example.test/gemini",
        },
        openai: {
          apiKey: "openai-secret",
          baseURL: "https://example.test/openai",
        },
      },
    });
  });

  it("keeps default provider and model undefined when env does not specify them", () => {
    expect(readLlmProviderConfig({}).defaultProviderId).toBeUndefined();
    expect(readLlmProviderConfig({}).defaultModelId).toBeUndefined();
  });

  it("parses AGENTS.md byte limit with default, invalid fallback, and positive overrides", () => {
    expect(parseMaxAgentsMdBytes(undefined)).toBe(64 * 1024);
    expect(parseMaxAgentsMdBytes("nope")).toBe(64 * 1024);
    expect(parseMaxAgentsMdBytes("0")).toBe(64 * 1024);
    expect(parseMaxAgentsMdBytes("-1")).toBe(64 * 1024);
    expect(parseMaxAgentsMdBytes("128")).toBe(128);
  });

  it("reads workspace instruction config from runtime env", () => {
    expect(
      readWorkspaceInstructionsConfig({
        SIMPLE_AI_AGENT_MAX_AGENTS_MD_BYTES: "2048",
      }),
    ).toEqual({ maxAgentsMdBytes: 2048 });
  });
});
