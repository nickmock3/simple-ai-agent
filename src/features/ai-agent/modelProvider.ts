import { createOpenAI, type OpenAIProvider, type OpenAIProviderSettings } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type ModelProvider = {
  getLanguageModel(modelId: string): LanguageModel;
};

type CreateOpenAIModelProviderOptions = {
  createOpenAIProvider?: (settings: OpenAIProviderSettings) => OpenAIProvider;
  env?: Partial<Pick<NodeJS.ProcessEnv, "OPENAI_API_KEY">>;
};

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
