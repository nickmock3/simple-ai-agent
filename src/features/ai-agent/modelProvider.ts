import {
  createAnthropic,
  type AnthropicProvider,
  type AnthropicProviderSettings,
} from "@ai-sdk/anthropic";
import { createDeepSeek, type DeepSeekProvider, type DeepSeekProviderSettings } from "@ai-sdk/deepseek";
import {
  createGoogleGenerativeAI,
  type GoogleGenerativeAIProvider,
  type GoogleGenerativeAIProviderSettings,
} from "@ai-sdk/google";
import { createOpenAI, type OpenAIProvider, type OpenAIProviderSettings } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { readLlmProviderConfig, type LlmProviderConfig } from "./runtimeEnv";

export type ModelProvider = {
  getLanguageModel(modelId: string): LanguageModel;
};

export type LlmProviderId = "anthropic" | "deepseek" | "openai" | "gemini";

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
  config?: LlmProviderConfig["providers"]["openai"];
};

type CreateDeepSeekModelProviderOptions = {
  createDeepSeekProvider?: (settings: DeepSeekProviderSettings) => DeepSeekProvider;
  config?: LlmProviderConfig["providers"]["deepseek"];
};

type CreateGeminiModelProviderOptions = {
  createGoogleProvider?: (settings: GoogleGenerativeAIProviderSettings) => GoogleGenerativeAIProvider;
  config?: LlmProviderConfig["providers"]["gemini"];
};

type CreateAnthropicModelProviderOptions = {
  createAnthropicProvider?: (settings: AnthropicProviderSettings) => AnthropicProvider;
  config?: LlmProviderConfig["providers"]["anthropic"];
};

type CreateLlmProviderPluginsOptions = {
  config?: LlmProviderConfig;
  createAnthropicProvider?: (settings: AnthropicProviderSettings) => AnthropicProvider;
  createDeepSeekProvider?: (settings: DeepSeekProviderSettings) => DeepSeekProvider;
  createGoogleProvider?: (settings: GoogleGenerativeAIProviderSettings) => GoogleGenerativeAIProvider;
  createOpenAIProvider?: (settings: OpenAIProviderSettings) => OpenAIProvider;
};

type ListAvailableLlmProvidersOptions = {
  config?: LlmProviderConfig;
  plugins?: LlmProviderPlugin[];
  requireTools?: boolean;
};

type ResolveChatModelSelectionOptions = {
  config?: LlmProviderConfig;
  plugins?: LlmProviderPlugin[];
  requireTools?: boolean;
  requestedSelection?: ChatModelSelection;
};

const defaultDeepSeekBaseURL = "https://api.deepseek.com";
const defaultGeminiBaseURL = "https://generativelanguage.googleapis.com/v1beta";
const defaultOpenAIBaseURL = "https://api.openai.com/v1";
const defaultAnthropicBaseURL = "https://api.anthropic.com/v1";

function createDeepSeekModelProviderPlugin(
  options: CreateDeepSeekModelProviderOptions = {},
): LlmProviderPlugin {
  const config = options.config ?? readLlmProviderConfig().providers.deepseek;
  const createDeepSeekProvider = options.createDeepSeekProvider ?? createDeepSeek;

  return {
    kind: "llm-provider",
    createModel(modelId) {
      const apiKey = config.apiKey;
      if (!apiKey) {
        throw new Error("DEEPSEEK_API_KEY is required to create a DeepSeek language model");
      }

      return createDeepSeekProvider({
        apiKey,
        baseURL: config.baseURL ?? defaultDeepSeekBaseURL,
      }).chat(modelId);
    },
    displayName: "DeepSeek",
    envKey: "DEEPSEEK_API_KEY",
    id: "deepseek",
    models: [
      { displayName: "DeepSeek V4 Pro", id: "deepseek-v4-pro", supportsTools: true },
      { displayName: "DeepSeek V4 Flash", id: "deepseek-v4-flash", supportsTools: true },
    ],
  };
}

function createOpenAIModelProviderPlugin(
  options: CreateOpenAIModelProviderOptions = {},
): LlmProviderPlugin {
  const config = options.config ?? readLlmProviderConfig().providers.openai;
  const createOpenAIProvider = options.createOpenAIProvider ?? createOpenAI;

  return {
    kind: "llm-provider",
    createModel(modelId) {
      const apiKey = config.apiKey;
      if (!apiKey) {
        throw new Error("OPENAI_API_KEY is required to create an OpenAI language model");
      }

      return createOpenAIProvider({
        apiKey,
        baseURL: config.baseURL ?? defaultOpenAIBaseURL,
      })(modelId);
    },
    displayName: "OpenAI",
    envKey: "OPENAI_API_KEY",
    id: "openai",
    models: [
      { displayName: "GPT 5.4 Mini", id: "gpt-5.4-mini", supportsTools: true },
      { displayName: "GPT 5.5", id: "gpt-5.5", supportsTools: true },
    ],
  };
}

function createGeminiModelProviderPlugin(
  options: CreateGeminiModelProviderOptions = {},
): LlmProviderPlugin {
  const config = options.config ?? readLlmProviderConfig().providers.gemini;
  const createGoogleProvider = options.createGoogleProvider ?? createGoogleGenerativeAI;

  return {
    kind: "llm-provider",
    createModel(modelId) {
      const apiKey = config.apiKey;
      if (!apiKey) {
        throw new Error(
          "GOOGLE_GENERATIVE_AI_API_KEY is required to create a Gemini language model",
        );
      }

      return createGoogleProvider({
        apiKey,
        baseURL: config.baseURL ?? defaultGeminiBaseURL,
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
      {
        displayName: "Gemini 3.1 Pro",
        id: "gemini-3.1-pro",
        supportsTools: true,
      },
      {
        displayName: "Gemini 3.1 Flash",
        id: "gemini-3.1-flash",
        supportsTools: true,
      },
    ],
  };
}

function createAnthropicModelProviderPlugin(
  options: CreateAnthropicModelProviderOptions = {},
): LlmProviderPlugin {
  const config = options.config ?? readLlmProviderConfig().providers.anthropic;
  const createAnthropicProvider = options.createAnthropicProvider ?? createAnthropic;

  return {
    kind: "llm-provider",
    createModel(modelId) {
      const apiKey = config.apiKey;
      if (!apiKey) {
        throw new Error("ANTHROPIC_API_KEY is required to create an Anthropic language model");
      }

      return createAnthropicProvider({
        apiKey,
        baseURL: config.baseURL ?? defaultAnthropicBaseURL,
      })(modelId);
    },
    displayName: "Anthropic",
    envKey: "ANTHROPIC_API_KEY",
    id: "anthropic",
    models: [
      {
        displayName: "Claude Sonnet 4.6",
        id: "claude-sonnet-4-6",
        supportsTools: true,
      },
      {
        displayName: "Claude Opus 4.7",
        id: "claude-opus-4-7",
        supportsTools: true,
      },
      {
        displayName: "Claude Haiku 4.5",
        id: "claude-haiku-4-5",
        supportsTools: true,
      },
    ],
  };
}

export function createLlmProviderPlugins(
  options: CreateLlmProviderPluginsOptions = {},
): LlmProviderPlugin[] {
  const config = options.config ?? readLlmProviderConfig();

  return [
    createDeepSeekModelProviderPlugin({
      config: config.providers.deepseek,
      createDeepSeekProvider: options.createDeepSeekProvider,
    }),
    createOpenAIModelProviderPlugin({
      config: config.providers.openai,
      createOpenAIProvider: options.createOpenAIProvider,
    }),
    createGeminiModelProviderPlugin({
      config: config.providers.gemini,
      createGoogleProvider: options.createGoogleProvider,
    }),
    createAnthropicModelProviderPlugin({
      config: config.providers.anthropic,
      createAnthropicProvider: options.createAnthropicProvider,
    }),
  ];
}

export const defaultLlmProviderPlugins = createLlmProviderPlugins();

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

function defaultSelectionFromConfig(
  config: LlmProviderConfig = readLlmProviderConfig(),
): ChatModelSelection {
  const providerId = config.defaultProviderId;
  const modelId = config.defaultModelId;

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
  const requestedSelection = options.requestedSelection ?? defaultSelectionFromConfig(options.config);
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
  const config = options.config ?? readLlmProviderConfig();
  const plugins = options.plugins ?? defaultLlmProviderPlugins;
  const requireTools = options.requireTools ?? false;

  return plugins.map((plugin) => {
    const hasApiKey = Boolean(config.providers[plugin.id]?.apiKey);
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

export function createAnthropicModelProvider(
  options: CreateAnthropicModelProviderOptions = {},
): ModelProvider {
  const plugin = createAnthropicModelProviderPlugin(options);
  return {
    getLanguageModel(modelId) {
      return plugin.createModel(modelId);
    },
  };
}
