import { createDeepSeek, type DeepSeekProvider, type DeepSeekProviderSettings } from "@ai-sdk/deepseek";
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
  createDeepSeekProvider?: (settings: DeepSeekProviderSettings) => DeepSeekProvider;
  env?: Partial<
    Pick<NodeJS.ProcessEnv, "DEEPSEEK_API_KEY" | "SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL">
  >;
};

const defaultDeepSeekBaseURL = "https://api.deepseek.com";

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
  const createDeepSeekProvider = options.createDeepSeekProvider ?? createDeepSeek;

  return {
    getLanguageModel(modelId) {
      const apiKey = env.DEEPSEEK_API_KEY;
      if (!apiKey) {
        throw new Error("DEEPSEEK_API_KEY is required to create a DeepSeek language model");
      }

      return createDeepSeekProvider({
        apiKey,
        baseURL: env.SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL ?? defaultDeepSeekBaseURL,
      }).chat(modelId);
    },
  };
}
