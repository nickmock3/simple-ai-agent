import {
  createLlmProviderPlugins,
  defaultLlmProviderPlugins,
  listAvailableLlmProviders,
  type LlmProviderPlugin,
} from "./modelProvider";
import { createLlmSecretStore, type LlmSecretStore } from "./llmSecretStore";
import { readLlmProviderConfig, type LlmProviderConfig } from "./runtimeEnv";

export type ModelProviderApiOptions = {
  config?: LlmProviderConfig;
  llmProviderPlugins?: LlmProviderPlugin[];
  secretStore?: LlmSecretStore;
};

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

export function createModelProviderApiHandler(options: ModelProviderApiOptions = {}) {
  const config = options.config ?? readLlmProviderConfig();
  const llmProviderPlugins =
    options.llmProviderPlugins ??
    (options.config ? createLlmProviderPlugins({ config }) : defaultLlmProviderPlugins);
  const secretStore =
    options.secretStore ?? createLlmSecretStore({ env: options.config ? {} : process.env });

  return async function modelProviderApiHandler(request: Request): Promise<Response> {
    if (request.method !== "GET") {
      return jsonResponse({ message: "Method not allowed" }, 405);
    }

    const providersWithResolvedSecrets = {
      ...config.providers,
      anthropic: {
        ...config.providers.anthropic,
        apiKey:
          config.providers.anthropic.apiKey ??
          await secretStore.getApiKey("anthropic") ??
          undefined,
      },
      deepseek: {
        ...config.providers.deepseek,
        apiKey:
          config.providers.deepseek.apiKey ??
          await secretStore.getApiKey("deepseek") ??
          undefined,
      },
      gemini: {
        ...config.providers.gemini,
        apiKey:
          config.providers.gemini.apiKey ??
          await secretStore.getApiKey("gemini") ??
          undefined,
      },
      openai: {
        ...config.providers.openai,
        apiKey:
          config.providers.openai.apiKey ??
          await secretStore.getApiKey("openai") ??
          undefined,
      },
    };

    return jsonResponse(
      {
        providers: listAvailableLlmProviders({
          config: {
            ...config,
            providers: providersWithResolvedSecrets,
          },
          plugins: llmProviderPlugins,
          requireTools: true,
        }),
      },
      200,
    );
  };
}
