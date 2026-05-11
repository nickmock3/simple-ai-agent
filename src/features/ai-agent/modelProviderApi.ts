import {
  createLlmProviderPlugins,
  defaultLlmProviderPlugins,
  listAvailableLlmProviders,
  type LlmProviderPlugin,
} from "./modelProvider";
import { readLlmProviderConfig, type LlmProviderConfig } from "./runtimeEnv";

export type ModelProviderApiOptions = {
  config?: LlmProviderConfig;
  llmProviderPlugins?: LlmProviderPlugin[];
};

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

export function createModelProviderApiHandler(options: ModelProviderApiOptions = {}) {
  const config = options.config ?? readLlmProviderConfig();
  const llmProviderPlugins =
    options.llmProviderPlugins ??
    (options.config ? createLlmProviderPlugins({ config }) : defaultLlmProviderPlugins);

  return async function modelProviderApiHandler(request: Request): Promise<Response> {
    if (request.method !== "GET") {
      return jsonResponse({ message: "Method not allowed" }, 405);
    }

    return jsonResponse(
      {
        providers: listAvailableLlmProviders({
          config,
          plugins: llmProviderPlugins,
          requireTools: true,
        }),
      },
      200,
    );
  };
}
