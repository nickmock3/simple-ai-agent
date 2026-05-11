import {
  defaultLlmProviderPlugins,
  listAvailableLlmProviders,
  type LlmProviderPlugin,
} from "./modelProvider";

export type ModelProviderApiOptions = {
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  llmProviderPlugins?: LlmProviderPlugin[];
};

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

export function createModelProviderApiHandler(options: ModelProviderApiOptions = {}) {
  const llmProviderPlugins = options.llmProviderPlugins ?? defaultLlmProviderPlugins;
  const env = options.env ?? process.env;

  return async function modelProviderApiHandler(request: Request): Promise<Response> {
    if (request.method !== "GET") {
      return jsonResponse({ message: "Method not allowed" }, 405);
    }

    return jsonResponse(
      {
        providers: listAvailableLlmProviders({
          env,
          plugins: llmProviderPlugins,
          requireTools: true,
        }),
      },
      200,
    );
  };
}
