import { describe, expect, it, vi } from "vitest";
import {
  createLlmSecretStore,
  createSystemCredentialAdapter,
  unsupportedSystemCredentialAdapter,
  type SystemCredentialAdapter,
} from "./llmSecretStore";

function memoryAdapter(initial: Record<string, string> = {}): SystemCredentialAdapter {
  const values = new Map(Object.entries(initial));

  return {
    deletePassword: vi.fn(async (_service, account) => {
      values.delete(account);
    }),
    getPassword: vi.fn(async (_service, account) => values.get(account) ?? null),
    setPassword: vi.fn(async (_service, account, password) => {
      values.set(account, password);
    }),
  };
}

describe("LLM secret store", () => {
  it("resolves env API keys before system credentials and hides key bodies in status", async () => {
    const adapter = memoryAdapter({ "simple-ai-agent/openai": "system-openai-secret" });
    const store = createLlmSecretStore({
      adapter,
      env: { OPENAI_API_KEY: "env-openai-secret" },
    });

    await expect(store.getApiKey("openai")).resolves.toBe("env-openai-secret");
    await expect(store.getStatus("openai")).resolves.toEqual({
      canDelete: false,
      canUpdate: false,
      isConfigured: true,
      maskedSuffix: "cret",
      providerId: "openai",
      source: "env",
    });
    expect(JSON.stringify(await store.getStatus("openai"))).not.toContain("env-openai-secret");
    expect(JSON.stringify(await store.getStatus("openai"))).not.toContain("system-openai-secret");
  });

  it("reports, updates, and deletes system credential API keys", async () => {
    const adapter = memoryAdapter();
    const store = createLlmSecretStore({ adapter, env: {} });

    await expect(store.getStatus("deepseek")).resolves.toEqual({
      canDelete: false,
      canUpdate: true,
      isConfigured: false,
      providerId: "deepseek",
      source: "missing",
    });

    await store.setApiKey("deepseek", "deepseek-system-secret");

    await expect(store.getApiKey("deepseek")).resolves.toBe("deepseek-system-secret");
    await expect(store.getStatus("deepseek")).resolves.toEqual({
      canDelete: true,
      canUpdate: true,
      isConfigured: true,
      maskedSuffix: "cret",
      providerId: "deepseek",
      source: "system",
    });

    await store.deleteApiKey("deepseek");
    await expect(store.getApiKey("deepseek")).resolves.toBeNull();
  });

  it("rejects updates and deletes when an env key is configured", async () => {
    const store = createLlmSecretStore({
      adapter: memoryAdapter(),
      env: { GOOGLE_GENERATIVE_AI_API_KEY: "env-google-secret" },
    });

    await expect(store.setApiKey("gemini", "new-secret")).rejects.toThrow(/environment variable/i);
    await expect(store.deleteApiKey("gemini")).rejects.toThrow(/environment variable/i);
  });

  it("supports Anthropic env and system credential API keys", async () => {
    const adapter = memoryAdapter();
    const store = createLlmSecretStore({ adapter, env: {} });

    await store.setApiKey("anthropic", "anthropic-system-secret");

    await expect(store.getApiKey("anthropic")).resolves.toBe("anthropic-system-secret");
    await expect(store.getStatus("anthropic")).resolves.toEqual({
      canDelete: true,
      canUpdate: true,
      isConfigured: true,
      maskedSuffix: "cret",
      providerId: "anthropic",
      source: "system",
    });

    const envStore = createLlmSecretStore({
      adapter,
      env: { ANTHROPIC_API_KEY: "anthropic-env-secret" },
    });
    await expect(envStore.getApiKey("anthropic")).resolves.toBe("anthropic-env-secret");
    await expect(envStore.setApiKey("anthropic", "new-secret")).rejects.toThrow(
      /ANTHROPIC_API_KEY/,
    );
  });

  it("returns a clear unsupported error for unsupported operating systems", async () => {
    const store = createLlmSecretStore({
      adapter: unsupportedSystemCredentialAdapter("linux"),
      env: {},
    });

    await expect(store.getStatus("openai")).resolves.toMatchObject({
      canDelete: false,
      canUpdate: false,
      isConfigured: false,
      providerId: "openai",
      source: "missing",
    });
    await expect(store.setApiKey("openai", "secret")).rejects.toThrow(/not supported.*linux/i);
    await expect(store.deleteApiKey("openai")).rejects.toThrow(/not supported.*linux/i);
  });

  it("creates macOS, Windows, and unsupported adapters by platform", () => {
    expect(createSystemCredentialAdapter("darwin").kind).toBe("macos-keychain");
    expect(createSystemCredentialAdapter("win32").kind).toBe("windows-credential-manager");
    expect(createSystemCredentialAdapter("linux").kind).toBe("unsupported");
  });
});
