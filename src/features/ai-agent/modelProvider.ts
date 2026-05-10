import { createOpenAI, type OpenAIProvider, type OpenAIProviderSettings } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type ModelProvider = {
  getLanguageModel(modelId: string): LanguageModel;
};

type CreateOpenAIModelProviderOptions = {
  createOpenAIProvider?: (settings: OpenAIProviderSettings) => OpenAIProvider;
  env?: Partial<Pick<NodeJS.ProcessEnv, "OPENAI_API_KEY">>;
};

type CreateDeepSeekModelProviderOptions = {
  createOpenAIProvider?: (settings: OpenAIProviderSettings) => OpenAIProvider;
  env?: Partial<
    Pick<NodeJS.ProcessEnv, "DEEPSEEK_API_KEY" | "SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL">
  >;
  fetch?: typeof globalThis.fetch;
};

const defaultDeepSeekBaseURL = "https://api.deepseek.com";

function isChatCompletionsRequest(input: Parameters<typeof fetch>[0]): boolean {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  return url.endsWith("/chat/completions");
}

async function bodyWithDisabledThinking(body: BodyInit | null | undefined): Promise<BodyInit | null | undefined> {
  if (typeof body !== "string") {
    return body;
  }

  const parsedBody = JSON.parse(body) as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(parsedBody, "thinking")) {
    parsedBody.thinking = { type: "disabled" };
  }
  return JSON.stringify(parsedBody);
}

function createDeepSeekFetch(baseFetch: typeof globalThis.fetch): typeof globalThis.fetch {
  return async (input, init) => {
    if (!isChatCompletionsRequest(input)) {
      return baseFetch(input, init);
    }

    return baseFetch(input, {
      ...init,
      body: await bodyWithDisabledThinking(init?.body),
    });
  };
}

export function createOpenAIModelProvider(
  options: CreateOpenAIModelProviderOptions = {},
): ModelProvider {
  const env = options.env ?? process.env;
  const createOpenAIProvider = options.createOpenAIProvider ?? createOpenAI;

  return {
    getLanguageModel(modelId) {
      const apiKey = env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error("OPENAI_API_KEY is required to create an OpenAI language model");
      }

      return createOpenAIProvider({ apiKey })(modelId);
    },
  };
}

export function createDeepSeekModelProvider(
  options: CreateDeepSeekModelProviderOptions = {},
): ModelProvider {
  const env = options.env ?? process.env;
  const createOpenAIProvider = options.createOpenAIProvider ?? createOpenAI;
  const deepSeekFetch = createDeepSeekFetch(options.fetch ?? fetch);

  return {
    getLanguageModel(modelId) {
      const apiKey = env.DEEPSEEK_API_KEY;
      if (!apiKey) {
        throw new Error("DEEPSEEK_API_KEY is required to create a DeepSeek language model");
      }

      return createOpenAIProvider({
        apiKey,
        baseURL: env.SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL ?? defaultDeepSeekBaseURL,
        fetch: deepSeekFetch,
        name: "deepseek",
      }).chat(modelId as never);
    },
  };
}
