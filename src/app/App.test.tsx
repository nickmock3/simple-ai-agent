import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRouter } from "../router";

vi.mock("../features/workspace/WorkspaceBar", () => ({
  WorkspaceBar: ({
    onWorkspaceSelected,
    workspaceRoot,
  }: {
    onWorkspaceSelected: (workspaceRoot: string) => void;
    workspaceRoot: string | null;
  }) => (
    <div>
      <span>workspace {workspaceRoot ?? "none"}</span>
      <button type="button" onClick={() => onWorkspaceSelected("/tmp/workspace")}>
        ワークスペースを開く
      </button>
    </div>
  ),
}));

vi.mock("../features/file-tree/FileTreePane", () => ({
  FileTreePane: ({
    footer,
    refreshKey,
    showNoisyDirectories,
  }: {
    footer?: ReactNode;
    refreshKey: number;
    showNoisyDirectories?: boolean;
  }) => (
    <aside aria-label="ファイルツリー">
      <span>file tree refresh {refreshKey}</span>
      <span>show noisy {showNoisyDirectories ? "yes" : "no"}</span>
      {footer}
    </aside>
  ),
}));

vi.mock("../features/editor/EditorPane", () => ({
  EditorPane: ({
    onSendSelectionToChat,
    wrapLines,
  }: {
    onSendSelectionToChat?: (text: string) => void;
    wrapLines?: boolean;
  }) => (
    <section aria-label="テキストエディター">
      <span>wrap lines {wrapLines ? "yes" : "no"}</span>
      <button type="button" onClick={() => onSendSelectionToChat?.("selected editor text")}>
        選択範囲をチャットへ送る
      </button>
    </section>
  ),
}));

vi.mock("../features/ai-chat/ChatPane", () => ({
  ChatPane: ({
    appendedTextRequest,
    llmProviders,
    modelSelection,
    onAppliedEdit,
    onModelSelectionChange,
    paneLayoutResetControl,
  }: {
    appendedTextRequest?: { id: number; text: string } | null;
    llmProviders?: Array<{
      displayName: string;
      id: string;
      models: Array<{ available: boolean; displayName: string; id: string }>;
    }>;
    modelSelection?: { modelId: string; providerId: string } | null;
    onAppliedEdit?: (proposal: { operation: "create" | "createDirectory" | "edit"; path: string }) => void;
    onModelSelectionChange?: (modelSelection: { modelId: string; providerId: string } | null) => void;
    paneLayoutResetControl?: ReactNode;
  }) => (
    <aside aria-label="AIチャット" className="chat-pane">
      <div className="pane-heading">
        <h2>AI Chat</h2>
        <div className="pane-heading-actions">{paneLayoutResetControl}</div>
      </div>
      <span>appended text {appendedTextRequest?.text ?? "none"}</span>
      <span>chat model {modelSelection ? `${modelSelection.providerId}/${modelSelection.modelId}` : "none"}</span>
      <select
        aria-label="mock chat model"
        onChange={(event) => {
          const [providerId, modelId] = event.target.value.split(":");
          onModelSelectionChange?.(providerId && modelId ? { modelId, providerId } : null);
        }}
        value={modelSelection ? `${modelSelection.providerId}:${modelSelection.modelId}` : ""}
      >
        {llmProviders?.flatMap((provider) =>
          provider.models.map((model) => (
            <option disabled={!model.available} key={`${provider.id}:${model.id}`} value={`${provider.id}:${model.id}`}>
              {provider.displayName} / {model.displayName}
            </option>
          )),
        )}
      </select>
      <button
        type="button"
        onClick={() => onAppliedEdit?.({ operation: "create", path: "docs/new.md" })}
      >
        apply create
      </button>
    </aside>
  ),
}));

function providerResponse() {
  return new Response(
    JSON.stringify({
      providers: [
        {
          displayName: "Anthropic",
          id: "anthropic",
          models: [
            {
              available: true,
              displayName: "Claude Sonnet 4.6",
              id: "claude-sonnet-4-6",
              supportsTools: true,
            },
          ],
        },
        {
          displayName: "DeepSeek",
          id: "deepseek",
          models: [
            {
              available: true,
              displayName: "DeepSeek V4 Pro",
              id: "deepseek-v4-pro",
              supportsTools: true,
            },
          ],
        },
        {
          displayName: "OpenAI",
          id: "openai",
          models: [
            {
              available: true,
              displayName: "GPT 5.4 Mini",
              id: "gpt-5.4-mini",
              supportsTools: true,
            },
          ],
        },
        {
          displayName: "Gemini",
          id: "gemini",
          models: [
            {
              available: false,
              displayName: "Gemini 3.1 Flash Lite",
              id: "gemini-3.1-flash-lite",
              supportsTools: true,
              unavailableReason: "Gemini のAPIキーが未設定です。",
            },
          ],
        },
      ],
    }),
    { headers: { "Content-Type": "application/json" }, status: 200 },
  );
}

function secretResponse() {
  return new Response(
    JSON.stringify({
      providers: [
        {
          canDelete: false,
          canUpdate: true,
          isConfigured: false,
          providerId: "anthropic",
          source: "missing",
        },
        {
          canDelete: false,
          canUpdate: true,
          isConfigured: false,
          providerId: "deepseek",
          source: "missing",
        },
        {
          canDelete: true,
          canUpdate: true,
          isConfigured: true,
          maskedSuffix: "cret",
          providerId: "gemini",
          source: "system",
        },
        {
          canDelete: false,
          canUpdate: false,
          isConfigured: true,
          maskedSuffix: "cret",
          providerId: "openai",
          source: "env",
        },
      ],
    }),
    { headers: { "Content-Type": "application/json" }, status: 200 },
  );
}

function llmSettingsFetchResponse(input: string | URL | Request) {
  const url = String(input);

  if (url === "/api/llm/secrets") {
    return secretResponse();
  }

  return providerResponse();
}

async function renderApp(initialPath = "/editor") {
  const router = getRouter({
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  await act(async () => {
    await router.load();
  });

  return render(<RouterProvider router={router} />);
}

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("renders the three-pane editor shell", async () => {
    await renderApp("/editor");

    expect(screen.getByRole("main", { name: "シンプルAIエージェント" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ワークスペースを開く" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "ファイルツリー" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "テキストエディター" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "AIチャット" })).toBeInTheDocument();
  });

  it("saves a selected workspace root to localStorage", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => llmSettingsFetchResponse(input));
    await renderApp("/editor");

    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));

    expect(localStorage.getItem("simple-ai-agent:last-workspace-root")).toBe("/tmp/workspace");
    expect(screen.getByText("workspace /tmp/workspace")).toBeInTheDocument();
  });

  it("restores a stored workspace root only after server validation succeeds", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/tmp/stored-workspace");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ workspaceRoot: "/private/tmp/stored-workspace" }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    );

    await renderApp("/editor");

    expect(screen.getByText("workspace none")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("workspace /private/tmp/stored-workspace")).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/workspace/validate", {
      body: JSON.stringify({ workspaceRoot: "/tmp/stored-workspace" }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
    expect(localStorage.getItem("simple-ai-agent:last-workspace-root")).toBe(
      "/private/tmp/stored-workspace",
    );
  });

  it("removes a stored workspace root when server validation fails", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/tmp/deleted-workspace");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ code: "workspace_selection_failed", message: "missing" }), {
        headers: { "Content-Type": "application/json" },
        status: 400,
      }),
    );

    await renderApp("/editor");

    await waitFor(() => {
      expect(localStorage.getItem("simple-ai-agent:last-workspace-root")).toBeNull();
    });
    expect(screen.getByText("workspace none")).toBeInTheDocument();
  });

  it("refreshes the file tree after an AI create proposal is applied", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => llmSettingsFetchResponse(input));
    await renderApp("/editor");

    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));
    expect(screen.getByText("file tree refresh 0")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "apply create" }));

    expect(screen.getByText("file tree refresh 1")).toBeInTheDocument();
  });

  it("passes selected editor text to the chat pane", async () => {
    await renderApp("/editor");

    expect(screen.getByText("appended text none")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "選択範囲をチャットへ送る" }));

    expect(screen.getByText("appended text selected editor text")).toBeInTheDocument();
  });

  it("switches to the settings page from the app sidebar, persists UI settings, and shares model selection with chat", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => llmSettingsFetchResponse(input));
    await renderApp("/editor");

    expect(screen.getByRole("navigation", { name: "画面切り替え" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "エディット画面" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "設定ページ" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "設定ページ" })).toHaveAttribute(
      "data-sidebar-placement",
      "bottom",
    );
    expect(
      screen.getByRole("link", { name: "設定ページ" }).querySelector("[data-icon='settings-gear']"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "設定を開く" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));
    fireEvent.click(screen.getByRole("link", { name: "設定ページ" }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "設定ページ" })).toHaveAttribute("aria-current", "page");
    });
    expect(screen.getByRole("link", { name: "エディット画面" })).not.toHaveAttribute("aria-current");
    expect(screen.queryByRole("region", { name: "エディターワークスペース" })).not.toBeInTheDocument();
    const settingsPage = await screen.findByRole("region", { name: "設定" });
    expect(screen.queryByRole("dialog", { name: "設定" })).not.toBeInTheDocument();
    const modelSelect = await screen.findByLabelText("LLMモデル");
    fireEvent.change(modelSelect, { target: { value: "openai:gpt-5.4-mini" } });
    fireEvent.click(screen.getByLabelText("エディターの行を折り返す"));
    fireEvent.click(screen.getByLabelText("ノイズディレクトリを表示する"));

    expect(screen.getAllByRole("option", { name: /Gemini 3.1 Flash Lite/ })[0]).toBeDisabled();
    expect(screen.getByText("Gemini のAPIキーが未設定です。")).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "ファイルツリー" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "テキストエディター" })).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "AIチャット" })).not.toBeInTheDocument();
    expect(localStorage.getItem("simple-ai-agent:user-settings:v1")).toContain("gpt-5.4-mini");

    fireEvent.click(screen.getByRole("link", { name: "エディット画面" }));
    await waitFor(() => {
      expect(screen.getByRole("region", { name: "エディターワークスペース" })).toBeInTheDocument();
    });
    expect(screen.getByText("chat model openai/gpt-5.4-mini")).toBeInTheDocument();
    expect(screen.getByText("wrap lines no")).toBeInTheDocument();
    expect(screen.getByText("show noisy yes")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("mock chat model"), {
      target: { value: "deepseek:deepseek-v4-pro" },
    });
    expect(screen.getByText("chat model deepseek/deepseek-v4-pro")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "設定ページ" }));
    expect(settingsPage).not.toBeInTheDocument();
    expect(await screen.findByLabelText("LLMモデル")).toHaveValue("deepseek:deepseek-v4-pro");
  });

  it("manages LLM API keys without persisting or redisplaying key bodies", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);

      if (url === "/api/llm/providers") {
        return providerResponse();
      }

      if (url === "/api/llm/secrets" && (!init?.method || init.method === "GET")) {
        return secretResponse();
      }

      if (url === "/api/llm/secrets/deepseek" && init?.method === "PUT") {
        expect(init.body).toBe(JSON.stringify({ apiKey: "deepseek-new-secret" }));
        return new Response(
          JSON.stringify({
            provider: {
              canDelete: true,
              canUpdate: true,
              isConfigured: true,
              maskedSuffix: "cret",
              providerId: "deepseek",
              source: "system",
            },
          }),
          { headers: { "Content-Type": "application/json" }, status: 200 },
        );
      }

      if (url === "/api/llm/secrets/gemini" && init?.method === "DELETE") {
        return new Response(
          JSON.stringify({
            provider: {
              canDelete: false,
              canUpdate: true,
              isConfigured: false,
              providerId: "gemini",
              source: "missing",
            },
          }),
          { headers: { "Content-Type": "application/json" }, status: 200 },
        );
      }

      throw new Error(`Unexpected fetch ${url}`);
    });

    await renderApp("/editor");
    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));
    fireEvent.click(screen.getByRole("link", { name: "設定ページ" }));

    const deepseekInput = await screen.findByLabelText("DeepSeek APIキー");
    expect(screen.getByText("Anthropic: 未設定")).toBeInTheDocument();
    expect(screen.getByLabelText("Anthropic APIキー")).toBeEnabled();
    expect(screen.getByText("DeepSeek: 未設定")).toBeInTheDocument();
    expect(await screen.findByText("Gemini: アプリに保存済み (末尾 cret)")).toBeInTheDocument();
    expect(screen.getByText("OpenAI: 環境変数で設定済み (末尾 cret)")).toBeInTheDocument();
    expect(screen.getByLabelText("OpenAI APIキー")).toBeDisabled();
    expect(screen.getByRole("button", { name: "OpenAI APIキーを保存" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "OpenAI APIキーを削除" })).toBeDisabled();
    expect(screen.getByText("環境変数が優先されるため、アプリから変更できません。")).toBeInTheDocument();

    fireEvent.change(deepseekInput, { target: { value: "deepseek-new-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "DeepSeek APIキーを保存" }));

    await waitFor(() => {
      expect(deepseekInput).toHaveValue("");
    });
    expect(screen.queryByDisplayValue("deepseek-new-secret")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("deepseek-new-secret");
    expect(JSON.stringify(localStorage)).not.toContain("deepseek-new-secret");

    fireEvent.click(screen.getByRole("button", { name: "Gemini APIキーを削除" }));
    await waitFor(() => {
      expect(fetchSpy.mock.calls.filter(([input]) => input === "/api/llm/providers")).toHaveLength(3);
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/llm/secrets/deepseek", {
      body: JSON.stringify({ apiKey: "deepseek-new-secret" }),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/llm/secrets/gemini", { method: "DELETE" });
  });

  it("renders /settings as a normal routed page without the editor panes", async () => {
    await renderApp("/settings");

    expect(screen.getByRole("link", { name: "設定ページ" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("region", { name: "設定" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ワークスペースを開く" })).not.toBeInTheDocument();
    expect(screen.queryByText("workspace none")).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "ファイルツリー" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "テキストエディター" })).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "AIチャット" })).not.toBeInTheDocument();
  });

  it("routes to the templates page and manages user workspace templates", async () => {
    let savedTemplate = {
      id: "notes-template",
      items: [
        { kind: "directory", path: "notes" },
        { content: "daily notes", kind: "file", path: "notes/today.md" },
      ],
      name: "Notes template",
      source: "user",
    };
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);

      if (url === "/api/workspace/templates" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            templates: [
              {
                id: "built-in/basic-workspace",
                items: [
                  { content: "# AGENTS.md\n", kind: "file", path: "AGENTS.md" },
                  { kind: "directory", path: "notes" },
                ],
                name: "Basic workspace",
                source: "built-in",
              },
              savedTemplate,
            ],
          }),
          { headers: { "Content-Type": "application/json" }, status: 200 },
        );
      }

      if (url === "/api/workspace/templates/notes-template" && init?.method === "PUT") {
        expect(JSON.parse(String(init.body))).toEqual({
          items: [
            { kind: "directory", path: "docs" },
            { content: "updated notes", kind: "file", path: "docs/readme.md" },
          ],
          name: "Docs template",
        });
        savedTemplate = {
          id: "notes-template",
          items: [
            { kind: "directory", path: "docs" },
            { content: "updated notes", kind: "file", path: "docs/readme.md" },
          ],
          name: "Docs template",
          source: "user",
        };
        return new Response(JSON.stringify({ template: savedTemplate }), {
          headers: { "Content-Type": "application/json" },
          status: 200,
        });
      }

      if (url === "/api/workspace/templates/notes-template" && init?.method === "DELETE") {
        return new Response(JSON.stringify({ ok: true }), {
          headers: { "Content-Type": "application/json" },
          status: 200,
        });
      }

      throw new Error(`Unexpected fetch ${url}`);
    });

    await renderApp("/editor");

    fireEvent.click(screen.getByRole("link", { name: "テンプレート管理" }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "テンプレート管理" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });
    expect(screen.queryByRole("region", { name: "エディターワークスペース" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ワークスペースを開く" })).not.toBeInTheDocument();
    expect(screen.queryByText("workspace none")).not.toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "テンプレート管理" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Basic workspace" })).toBeInTheDocument();
    expect(screen.getByText("アプリ内定義")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "内蔵テンプレートを複製" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "内蔵テンプレートを削除" })).not.toBeInTheDocument();
    expect(screen.getByText("AGENTS.md")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Notes template" }));
    fireEvent.change(screen.getByLabelText("テンプレート名"), { target: { value: "Docs template" } });
    fireEvent.change(screen.getByLabelText("ディレクトリ 1"), { target: { value: "docs" } });
    fireEvent.change(screen.getByLabelText("ファイルパス 2"), { target: { value: "docs/readme.md" } });
    fireEvent.change(screen.getByLabelText("ファイル本文 2"), { target: { value: "updated notes" } });

    expect(screen.getByText("検証OK")).toBeInTheDocument();
    expect(screen.getByText("docs/readme.md")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(screen.getByText("保存しました。")).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/workspace/templates/notes-template", {
      body: JSON.stringify({
        items: [
          { kind: "directory", path: "docs" },
          { content: "updated notes", kind: "file", path: "docs/readme.md" },
        ],
        name: "Docs template",
      }),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    });

    fireEvent.change(screen.getByLabelText("ファイルパス 2"), { target: { value: "docs/deep/readme.md" } });
    expect(screen.getByText("ファイルは直下または一層ディレクトリ直下だけに作成できます。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("ファイルパス 2"), { target: { value: "docs/readme.md" } });
    fireEvent.click(screen.getByRole("button", { name: "項目を追加" }));
    fireEvent.click(screen.getByRole("button", { name: "項目 3 を削除" }));
    expect(screen.queryByLabelText("ディレクトリ 3")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "削除" }));

    await waitFor(() => {
      expect(screen.getByText("削除しました。")).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/workspace/templates/notes-template", {
      method: "DELETE",
    });
  });

  it("does not restore the last workspace when the setting is disabled", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/tmp/stored-workspace");
    localStorage.setItem(
      "simple-ai-agent:user-settings:v1",
      JSON.stringify({
        restoreLastWorkspace: false,
        showNoisyDirectories: false,
        wrapEditorLines: true,
      }),
    );
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(providerResponse());

    await renderApp("/editor");

    expect(screen.getByText("workspace none")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalledWith("/api/workspace/validate", expect.anything());
  });

  it("falls back to safe default settings when saved settings are invalid", async () => {
    localStorage.setItem("simple-ai-agent:user-settings:v1", "{bad json");

    await renderApp("/editor");

    expect(screen.getByText("wrap lines yes")).toBeInTheDocument();
    expect(screen.getByText("show noisy no")).toBeInTheDocument();
  });

  it("resizes the editor and chat panes by dragging the divider and resets them", async () => {
    await renderApp("/editor");

    const layout = screen.getByRole("region", { name: "エディターワークスペース" });
    vi.spyOn(layout, "getBoundingClientRect").mockReturnValue({
      bottom: 700,
      height: 600,
      left: 0,
      right: 1200,
      toJSON: () => ({}),
      top: 100,
      width: 1200,
      x: 0,
      y: 100,
    });

    const divider = screen.getByRole("separator", { name: "中央ペインとAIチャットの幅を調整" });
    expect(screen.queryByRole("button", { name: "中央ペインとAIチャットの幅をリセット" })).not.toBeInTheDocument();

    fireEvent.pointerDown(divider, { clientX: 820, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 920, pointerId: 1 });
    fireEvent.pointerUp(window, { pointerId: 1 });

    expect(layout).toHaveStyle({
      gridTemplateColumns: "minmax(250px, calc(100% - 670px - 260px - 1px)) 670px 1px 260px",
    });

    const resetButton = screen.getByRole("button", { name: "中央ペインとAIチャットの幅をリセット" });
    expect(resetButton.closest(".pane-heading-actions")).not.toBeNull();
    expect(resetButton.closest(".pane-resize-control")).toBeNull();

    fireEvent.click(resetButton);

    expect(layout).not.toHaveAttribute("style");
  });
});
