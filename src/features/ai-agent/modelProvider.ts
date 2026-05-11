import { createDeepSeek, type DeepSeekProvider, type DeepSeekProviderSettings } from "@ai-sdk/deepseek";
import {
  createGoogleGenerativeAI,
  type GoogleGenerativeAIProvider,
  type GoogleGenerativeAIProviderSettings,
} from "@ai-sdk/google";
import { createOpenAI, type OpenAIProvider, type OpenAIProviderSettings } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type ModelProvider = {
  getLanguageModel(modelId: string): LanguageModel;
};

export type LlmProviderId = "deepseek" | "openai" | "gemini";

export type LlmModelDefinition = {
  displayName: string;
  id: string;
  supportsTools: boolean;
};

export type LlmProviderPlugin = {
  kind: "llm-provider";
  createModel(modelId: string): LanguageModel;
  displayName: string;
  envKey: string;
  id: LlmProviderId;
  models: LlmModelDefinition[];
};

export type ChatModelSelection = {
  modelId: string;
  providerId: string;
};

export type ResolvedChatModelSelection = ChatModelSelection & {
  model: LlmModelDefinition;
  plugin: LlmProviderPlugin;
};

export type AvailableLlmModel = LlmModelDefinition & {
  available: boolean;
  unavailableReason?: string;
};

export type AvailableLlmProvider = {
  displayName: string;
  id: LlmProviderId;
  models: AvailableLlmModel[];
};

type CreateOpenAIModelProviderOptions = {
  createOpenAIProvider?: (settings: OpenAIProviderSettings) => OpenAIProvider;
  env?: Partial<Pick<NodeJS.ProcessEnv, "OPENAI_API_KEY" | "SIMPLE_AI_AGENT_OPENAI_BASE_URL">>;
};

type CreateDeepSeekModelProviderOptions = {
  createDeepSeekProvider?: (settings: DeepSeekProviderSettings) => DeepSeekProvider;
  env?: Partial<
    Pick<
      NodeJS.ProcessEnv,
      "DEEPSEEK_API_KEY" | "SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL"
    >
  >;
};

type CreateGeminiModelProviderOptions = {
  createGoogleProvider?: (settings: GoogleGenerativeAIProviderSettings) => GoogleGenerativeAIProvider;
  env?: Partial<
    Pick<
      NodeJS.ProcessEnv,
      "GOOGLE_GENERATIVE_AI_API_KEY" | "SIMPLE_AI_AGENT_GEMINI_BASE_URL"
    >
  >;
};

type CreateLlmProviderPluginsOptions = {
  env?: Partial<
    Pick<
      NodeJS.ProcessEnv,
      | "DEEPSEEK_API_KEY"
      | "GOOGLE_GENERATIVE_AI_API_KEY"
      | "OPENAI_API_KEY"
      | "SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL"
      | "SIMPLE_AI_AGENT_DEFAULT_MODEL"
      | "SIMPLE_AI_AGENT_DEFAULT_PROVIDER"
      | "SIMPLE_AI_AGENT_GEMINI_BASE_URL"
      | "SIMPLE_AI_AGENT_OPENAI_BASE_URL"
    >
  >;
  createDeepSeekProvider?: (settings: DeepSeekProviderSettings) => DeepSeekProvider;
  createGoogleProvider?: (settings: GoogleGenerativeAIProviderSettings) => GoogleGenerativeAIProvider;
  createOpenAIProvider?: (settings: OpenAIProviderSettings) => OpenAIProvider;
};

type ListAvailableLlmProvidersOptions = {
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  plugins?: LlmProviderPlugin[];
  requireTools?: boolean;
};

type ResolveChatModelSelectionOptions = {
  env?: Partial<
    Pick<
      NodeJS.ProcessEnv,
      "SIMPLE_AI_AGENT_DEFAULT_MODEL" | "SIMPLE_AI_AGENT_DEFAULT_PROVIDER"
    >
  >;
  plugins?: LlmProviderPlugin[];
  requireTools?: boolean;
  requestedSelection?: ChatModelSelection;
};

const defaultDeepSeekBaseURL = "https://api.deepseek.com";
const defaultGeminiBaseURL = "https://generativelanguage.googleapis.com/v1beta";
const defaultOpenAIBaseURL = "https://api.openai.com/v1";

function createDeepSeekModelProviderPlugin(
  options: CreateDeepSeekModelProviderOptions = {},
): LlmProviderPlugin {
  const env = options.env ?? process.env;
  const createDeepSeekProvider = options.createDeepSeekProvider ?? createDeepSeek;

  return {
    kind: "llm-provider",
    createModel(modelId) {
      const apiKey = env.DEEPSEEK_API_KEY;
      if (!apiKey) {
        throw new Error("DEEPSEEK_API_KEY is required to create a DeepSeek language model");
      }

      return createDeepSeekProvider({
        apiKey,
        baseURL: env.SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL ?? defaultDeepSeekBaseURL,
      }).chat(modelId);
    },
    displayName: "DeepSeek",
    envKey: "DEEPSEEK_API_KEY",
    id: "deepseek",
    models: [{ displayName: "DeepSeek V4 Pro", id: "deepseek-v4-pro", supportsTools: true }],
  };
}

function createOpenAIModelProviderPlugin(
  options: CreateOpenAIModelProviderOptions = {},
): LlmProviderPlugin {
  const env = options.env ?? process.env;
  const createOpenAIProvider = options.createOpenAIProvider ?? createOpenAI;

  return {
    kind: "llm-provider",
    createModel(modelId) {
      const apiKey = env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error("OPENAI_API_KEY is required to create an OpenAI language model");
      }

      return createOpenAIProvider({
        apiKey,
        baseURL: env.SIMPLE_AI_AGENT_OPENAI_BASE_URL ?? defaultOpenAIBaseURL,
      })(modelId);
    },
    displayName: "OpenAI",
    envKey: "OPENAI_API_KEY",
    id: "openai",
    models: [{ displayName: "GPT 5.4 Mini", id: "gpt-5.4-mini", supportsTools: true }],
  };
}

function createGeminiModelProviderPlugin(
  options: CreateGeminiModelProviderOptions = {},
): LlmProviderPlugin {
  const env = options.env ?? process.env;
  const createGoogleProvider = options.createGoogleProvider ?? createGoogleGenerativeAI;

  return {
    kind: "llm-provider",
    createModel(modelId) {
      const apiKey = env.GOOGLE_GENERATIVE_AI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "GOOGLE_GENERATIVE_AI_API_KEY is required to create a Gemini language model",
        );
      }

      return createGoogleProvider({
        apiKey,
        baseURL: env.SIMPLE_AI_AGENT_GEMINI_BASE_URL ?? defaultGeminiBaseURL,
      })(modelId);
    },
    displayName: "Gemini",
    envKey: "GOOGLE_GENERATIVE_AI_API_KEY",
    id: "gemini",
    models: [
      {
        displayName: "Gemini 3.1 Flash Lite",
        id: "gemini-3.1-flash-lite",
        supportsTools: true,
      },
    ],
  };
}

export const defaultLlmProviderPlugins = [
  createDeepSeekModelProviderPlugin(),
  createOpenAIModelProviderPlugin(),
  createGeminiModelProviderPlugin(),
];

function findProviderPlugin(
  providerId: string,
  plugins: LlmProviderPlugin[],
): LlmProviderPlugin | undefined {
  return plugins.find((plugin) => plugin.id === providerId);
}

function findModelDefinition(
  plugin: LlmProviderPlugin,
  modelId: string,
): LlmModelDefinition | undefined {
  return plugin.models.find((model) => model.id === modelId);
}

function defaultSelectionFromEnv(
  env: ResolveChatModelSelectionOptions["env"] = process.env,
): ChatModelSelection {
  const providerId = env.SIMPLE_AI_AGENT_DEFAULT_PROVIDER;
  const modelId = env.SIMPLE_AI_AGENT_DEFAULT_MODEL;

  if (providerId && modelId) {
    return {
      modelId,
      providerId: providerId as LlmProviderId,
    };
  }

  return {
    modelId: "deepseek-v4-pro",
    providerId: "deepseek",
  };
}

export function resolveChatModelSelection(
  options: ResolveChatModelSelectionOptions = {},
): ResolvedChatModelSelection {
  const plugins = options.plugins ?? defaultLlmProviderPlugins;
  const requestedSelection = options.requestedSelection ?? defaultSelectionFromEnv(options.env);
  const plugin = findProviderPlugin(requestedSelection.providerId, plugins);

  if (!plugin) {
    throw new Error(`Unknown LLM provider "${requestedSelection.providerId}"`);
  }

  const model = findModelDefinition(plugin, requestedSelection.modelId);
  if (!model) {
    throw new Error(
      `Unknown model "${requestedSelection.modelId}" for LLM provider "${requestedSelection.providerId}"`,
    );
  }

  if (options.requireTools && !model.supportsTools) {
    throw new Error(
      `Model "${requestedSelection.providerId}/${requestedSelection.modelId}" does not support tools`,
    );
  }

  const selection = {
    modelId: requestedSelection.modelId,
    providerId: requestedSelection.providerId,
  } as ResolvedChatModelSelection;

  Object.defineProperty(selection, "model", {
    configurable: false,
    enumerable: false,
    value: model,
    writable: false,
  });

  Object.defineProperty(selection, "plugin", {
    configurable: false,
    enumerable: false,
    value: plugin,
    writable: false,
  });

  return selection;
}

export function listAvailableLlmProviders(
  options: ListAvailableLlmProvidersOptions = {},
): AvailableLlmProvider[] {
  const env = options.env ?? process.env;
  const plugins = options.plugins ?? defaultLlmProviderPlugins;
  const requireTools = options.requireTools ?? false;

  return plugins.map((plugin) => {
    const hasApiKey = Boolean(env[plugin.envKey]);
    return {
      displayName: plugin.displayName,
      id: plugin.id,
      models: plugin.models.map((model) => {
        if (requireTools && !model.supportsTools) {
          return {
            ...model,
            available: false,
            unavailableReason: "このモデルはツール実行に対応していません。",
          };
        }

        if (!hasApiKey) {
          return {
            ...model,
            available: false,
            unavailableReason: `${plugin.displayName} のAPIキーが未設定です。`,
          };
        }

        return {
          ...model,
          available: true,
        };
      }),
    };
  });
}

export function createLlmModelProvider(
  selection: ResolvedChatModelSelection,
): ModelProvider {
  return {
    getLanguageModel(modelId) {
      if (modelId !== selection.modelId) {
        throw new Error(
          `Selected model provider was resolved for "${selection.providerId}/${selection.modelId}" but "${modelId}" was requested`,
        );
      }

      return selection.plugin.createModel(selection.modelId);
    },
  };
}

export function createOpenAIModelProvider(
  options: CreateOpenAIModelProviderOptions = {},
): ModelProvider {
  const plugin = createOpenAIModelProviderPlugin(options);
  return {
    getLanguageModel(modelId) {
      return plugin.createModel(modelId);
    },
  };
}

export function createDeepSeekModelProvider(
  options: CreateDeepSeekModelProviderOptions = {},
): ModelProvider {
  const plugin = createDeepSeekModelProviderPlugin(options);
  return {
    getLanguageModel(modelId) {
      return plugin.createModel(modelId);
    },
  };
}

export function createGeminiModelProvider(
  options: CreateGeminiModelProviderOptions = {},
): ModelProvider {
  const plugin = createGeminiModelProviderPlugin(options);
  return {
    getLanguageModel(modelId) {
      return plugin.createModel(modelId);
    },
  };
}
