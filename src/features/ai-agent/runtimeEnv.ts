export const DEFAULT_MAX_AGENTS_MD_BYTES = 64 * 1024;

export type RuntimeEnv = Record<string, string | undefined>;

export type LlmProviderRuntimeConfig = {
  apiKey?: string;
  baseURL?: string;
};

export type LlmProviderConfig = {
  defaultModelId?: string;
  defaultProviderId?: string;
  providers: {
    anthropic: LlmProviderRuntimeConfig;
    deepseek: LlmProviderRuntimeConfig;
    gemini: LlmProviderRuntimeConfig;
    openai: LlmProviderRuntimeConfig;
  };
};

export type WorkspaceInstructionsConfig = {
  maxAgentsMdBytes: number;
};

export function parseMaxAgentsMdBytes(rawValue: string | undefined): number {
  if (!rawValue) {
    return DEFAULT_MAX_AGENTS_MD_BYTES;
  }

  const parsedValue = Number.parseInt(rawValue, 10);
  if (!Number.isSafeInteger(parsedValue) || parsedValue <= 0) {
    return DEFAULT_MAX_AGENTS_MD_BYTES;
  }

  return parsedValue;
}

export function readLlmProviderConfig(env: RuntimeEnv = process.env): LlmProviderConfig {
  return {
    defaultModelId: env.SIMPLE_AI_AGENT_DEFAULT_MODEL,
    defaultProviderId: env.SIMPLE_AI_AGENT_DEFAULT_PROVIDER,
    providers: {
      anthropic: {
        apiKey: env.ANTHROPIC_API_KEY,
        baseURL: env.SIMPLE_AI_AGENT_ANTHROPIC_BASE_URL,
      },
      deepseek: {
        apiKey: env.DEEPSEEK_API_KEY,
        baseURL: env.SIMPLE_AI_AGENT_DEEPSEEK_BASE_URL,
      },
      gemini: {
        apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
        baseURL: env.SIMPLE_AI_AGENT_GEMINI_BASE_URL,
      },
      openai: {
        apiKey: env.OPENAI_API_KEY,
        baseURL: env.SIMPLE_AI_AGENT_OPENAI_BASE_URL,
      },
    },
  };
}

export function readWorkspaceInstructionsConfig(
  env: RuntimeEnv = process.env,
): WorkspaceInstructionsConfig {
  return {
    maxAgentsMdBytes: parseMaxAgentsMdBytes(env.SIMPLE_AI_AGENT_MAX_AGENTS_MD_BYTES),
  };
}
