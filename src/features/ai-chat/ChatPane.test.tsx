import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPane } from "./ChatPane";

describe("ChatPane", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads the latest conversation for the active workspace", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          activeConversation: {
            createdAt: "2026-05-09T00:00:00.000Z",
            editProposals: [],
            id: "conv-1",
            lastOpenedAt: "2026-05-09T00:00:00.000Z",
            messages: [
              {
                content: "保存済みメッセージ",
                createdAt: "2026-05-09T00:01:00.000Z",
                id: "msg-1",
                role: "user",
              },
            ],
            title: "会話 1",
            updatedAt: "2026-05-09T00:01:00.000Z",
            workspaceId: "workspace",
          },
          conversations: [],
          errors: [],
        }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    await waitFor(() => {
      expect(screen.getByText("保存済みメッセージ")).toBeInTheDocument();
    });
  });

  it("renders basic Markdown in chat message content without enabling raw HTML", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          activeConversation: {
            createdAt: "2026-05-09T00:00:00.000Z",
            editProposals: [],
            id: "conv-markdown",
            lastOpenedAt: "2026-05-09T00:00:00.000Z",
            messages: [
              {
                content:
                  "## Plan\n\n- Read `README.md`\n- Visit [example](https://example.com)\n\n```ts\nconst ok = true;\n```\n\n<strong>raw</strong>",
                createdAt: "2026-05-09T00:01:00.000Z",
                id: "msg-1",
                role: "assistant",
              },
            ],
            title: "Markdown",
            toolActivities: [],
            updatedAt: "2026-05-09T00:01:00.000Z",
            workspaceId: "workspace",
          },
          conversations: [],
          errors: [],
        }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const heading = await screen.findByRole("heading", { level: 2, name: "Plan" });
    const message = heading.closest(".assistant-message");
    expect(message).not.toBeNull();
    expect(message?.querySelectorAll("li")).toHaveLength(2);
    expect(message?.querySelector("code")).toHaveTextContent("README.md");
    expect(message?.querySelector("pre code")).toHaveTextContent("const ok = true;");
    const link = screen.getByRole("link", { name: "example" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer noopener");
    expect(message?.querySelector("strong")).toBeNull();
    expect(message).toHaveTextContent("<strong>raw</strong>");
  });

  it("renders persisted plan blocks with item statuses", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          activeConversation: {
            createdAt: "2026-05-09T00:00:00.000Z",
            editProposals: [],
            id: "conv-plan",
            lastOpenedAt: "2026-05-09T00:00:00.000Z",
            messages: [
              {
                content: "進めます。",
                createdAt: "2026-05-09T00:01:00.000Z",
                id: "assistant-1",
                role: "assistant",
              },
            ],
            plans: [
              {
                assistantMessageId: "assistant-1",
                createdAt: "2026-05-09T00:01:00.000Z",
                id: "plan-1",
                items: [
                  { id: "inspect", status: "completed", title: "関連ファイルを確認" },
                  { detail: "テスト追加から進める", id: "implement", status: "in_progress", title: "実装する" },
                  { id: "verify", status: "pending", title: "確認する" },
                  { id: "blocked", status: "blocked", title: "外部確認待ち" },
                  { id: "skip", status: "skipped", title: "不要な作業" },
                ],
                updatedAt: "2026-05-09T00:01:00.000Z",
              },
            ],
            title: "Plan",
            toolActivities: [],
            updatedAt: "2026-05-09T00:01:00.000Z",
            workspaceId: "workspace",
          },
          conversations: [],
          errors: [],
        }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const plan = await screen.findByRole("group", { name: "Plan" });
    expect(plan).toHaveTextContent("関連ファイルを確認");
    expect(plan).toHaveTextContent("実装する");
    expect(plan).toHaveTextContent("テスト追加から進める");
    expect(plan.querySelectorAll(".plan-item.is-in_progress")).toHaveLength(1);
    expect(plan).toHaveTextContent("completed");
    expect(plan).toHaveTextContent("in_progress");
    expect(plan).toHaveTextContent("pending");
    expect(plan).toHaveTextContent("blocked");
    expect(plan).toHaveTextContent("skipped");
  });

  it("creates a new conversation from the chat pane", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [],
              id: "conv-2",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [],
              title: "新規会話",
              updatedAt: "2026-05-09T00:00:00.000Z",
              workspaceId: "workspace",
            },
          }),
          { headers: { "content-type": "application/json" }, status: 201 },
        ),
      );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    fireEvent.click(await screen.findByRole("button", { name: "新規会話" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/conversations", {
        body: JSON.stringify({ workspaceRoot: "/tmp/workspace" }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
    });
  });

  it("shows conversation actions in the chat pane heading", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ activeConversation: null, conversations: [], errors: [] }), {
        headers: { "content-type": "application/json" },
        status: 200,
      }),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const heading = await screen.findByRole("heading", { name: "AI Chat" });
    const paneHeading = heading.closest(".pane-heading");

    expect(paneHeading).not.toBeNull();
    expect(within(paneHeading as HTMLElement).getByRole("button", { name: "会話履歴を開く" })).toBeInTheDocument();
    expect(within(paneHeading as HTMLElement).getByRole("button", { name: "新規会話" })).toBeInTheDocument();
    expect(screen.queryByText("履歴なし")).not.toBeInTheDocument();
    expect(screen.queryByText("会話なし")).not.toBeInTheDocument();
  });

  it("uses compact icon-only buttons for chat conversation actions", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ activeConversation: null, conversations: [], errors: [] }), {
        headers: { "content-type": "application/json" },
        status: 200,
      }),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const historyButton = await screen.findByRole("button", { name: "会話履歴を開く" });
    const newConversationButton = screen.getByRole("button", { name: "新規会話" });

    for (const button of [historyButton, newConversationButton]) {
      expect(button).toHaveClass("conversation-toolbar-action");
      expect(button.querySelector("svg")).toBeInTheDocument();
    }
  });

  it("selects a conversation from the history modal and closes with Escape", async () => {
    const firstConversation = {
      createdAt: "2026-05-09T00:00:00.000Z",
      editProposals: [],
      id: "conv-1",
      lastOpenedAt: "2026-05-09T00:00:00.000Z",
      messages: [
        {
          content: "最初の会話",
          createdAt: "2026-05-09T00:01:00.000Z",
          id: "msg-1",
          role: "user",
        },
      ],
      title: "会話 1",
      updatedAt: "2026-05-09T00:01:00.000Z",
      workspaceId: "workspace",
    };
    const secondConversation = {
      ...firstConversation,
      id: "conv-2",
      lastOpenedAt: "2026-05-09T00:02:00.000Z",
      messages: [
        {
          content: "二番目の会話",
          createdAt: "2026-05-09T00:02:00.000Z",
          id: "msg-2",
          role: "assistant",
        },
      ],
      title: "会話 2",
      updatedAt: "2026-05-09T00:02:00.000Z",
    };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            activeConversation: firstConversation,
            conversations: [firstConversation, secondConversation],
            errors: [],
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ conversation: secondConversation }), {
        headers: { "content-type": "application/json" },
        status: 200,
      }));

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    await screen.findByText("最初の会話");
    fireEvent.click(screen.getByRole("button", { name: "会話履歴を開く" }));

    const dialog = screen.getByRole("dialog", { name: "会話履歴" });
    expect(dialog).toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "会話履歴" })).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "会話履歴を開く" }));
    fireEvent.click(screen.getByRole("button", { name: "会話 2" }));

    await waitFor(() => {
      expect(screen.getByText("二番目の会話")).toBeInTheDocument();
    });
    expect(screen.queryByRole("dialog", { name: "会話履歴" })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/conversations", {
      body: JSON.stringify({
        action: "touch",
        conversationId: "conv-2",
        workspaceRoot: "/tmp/workspace",
      }),
      headers: { "content-type": "application/json" },
      method: "PATCH",
    });
  });

  it("shows an empty state in the conversation history modal", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    await screen.findByText("ワークスペースを開いた後、ファイル調査、ripgrep検索、編集案の作成をAIに依頼できます。");
    fireEvent.click(screen.getByRole("button", { name: "会話履歴を開く" }));

    expect(screen.getByRole("dialog", { name: "会話履歴" })).toBeInTheDocument();
    expect(screen.getByText("会話履歴はありません。")).toBeInTheDocument();
  });

  it("sends chat messages to the agent endpoint and renders the assistant reply", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [],
              id: "conv-3",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [
                {
                  content: "質問です",
                  createdAt: "2026-05-09T00:01:00.000Z",
                  id: "msg-1",
                  role: "user",
                },
                {
                  content: "回答です",
                  createdAt: "2026-05-09T00:01:01.000Z",
                  id: "msg-2",
                  role: "assistant",
                },
              ],
              title: "質問です",
              updatedAt: "2026-05-09T00:01:01.000Z",
              workspaceId: "workspace",
            },
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );

    render(
      <ChatPane
        modelSelection={{ modelId: "deepseek-v4-pro", providerId: "deepseek" }}
        workspaceRoot="/tmp/workspace"
      />,
    );

    fireEvent.change(await screen.findByPlaceholderText("ワークスペースについて質問"), {
      target: { value: "質問です" },
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    expect(await screen.findByText("回答です")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/chat/messages", {
      body: JSON.stringify({
        content: "質問です",
        conversationId: undefined,
        modelSelection: {
          modelId: "deepseek-v4-pro",
          providerId: "deepseek",
        },
        workspaceRoot: "/tmp/workspace",
      }),
      headers: { accept: "application/x-ndjson", "content-type": "application/json" },
      method: "POST",
    });
  });

  it("sends the externally selected model on the next message", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [],
              id: "conv-model",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [
                {
                  content: "モデル指定",
                  createdAt: "2026-05-09T00:01:00.000Z",
                  id: "msg-1",
                  role: "user",
                },
              ],
              title: "モデル指定",
              updatedAt: "2026-05-09T00:01:00.000Z",
              workspaceId: "workspace",
            },
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );

    render(
      <ChatPane
        modelSelection={{ modelId: "gpt-5.4-mini", providerId: "openai" }}
        workspaceRoot="/tmp/workspace"
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("ワークスペースについて質問"), {
      target: { value: "モデル指定" },
    });
    const sendButton = screen.getByRole("button", { name: "送信" });
    await waitFor(() => {
      expect(sendButton).not.toBeDisabled();
    });
    fireEvent.click(sendButton);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/chat/messages", {
        body: JSON.stringify({
          content: "モデル指定",
          conversationId: undefined,
          modelSelection: {
            modelId: "gpt-5.4-mini",
            providerId: "openai",
          },
          workspaceRoot: "/tmp/workspace",
        }),
        headers: { accept: "application/x-ndjson", "content-type": "application/json" },
        method: "POST",
      });
    });
  });

  it("lets the chat pane change the selected model and uses it on submit", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [],
              id: "conv-chat-model",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [
                {
                  content: "モデルを変えて送信",
                  createdAt: "2026-05-09T00:01:00.000Z",
                  id: "msg-1",
                  role: "user",
                },
              ],
              title: "モデルを変えて送信",
              updatedAt: "2026-05-09T00:01:00.000Z",
              workspaceId: "workspace",
            },
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );
    let selectedModel = { modelId: "deepseek-v4-pro", providerId: "deepseek" };
    const onModelSelectionChange = vi.fn((nextModel) => {
      selectedModel = nextModel;
    });
    const { rerender } = render(
      <ChatPane
        llmProviders={[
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
          {
            displayName: "Anthropic",
            id: "anthropic",
            models: [
              {
                available: true,
                displayName: "Claude Sonnet 4.5",
                id: "claude-sonnet-4-5",
                supportsTools: true,
              },
            ],
          },
        ]}
        modelSelection={selectedModel}
        onModelSelectionChange={onModelSelectionChange}
        workspaceRoot="/tmp/workspace"
      />,
    );

    const selector = await screen.findByLabelText("チャットLLMモデル");
    expect(selector).toHaveValue("deepseek:deepseek-v4-pro");
    expect(screen.getByRole("option", { name: /Gemini 3.1 Flash Lite/ })).toBeDisabled();
    expect(screen.getByRole("option", { name: /Claude Sonnet 4.5/ })).toBeEnabled();
    expect(screen.getByText("Gemini のAPIキーが未設定です。")).toBeInTheDocument();

    fireEvent.change(selector, { target: { value: "anthropic:claude-sonnet-4-5" } });
    expect(onModelSelectionChange).toHaveBeenCalledWith({
      modelId: "claude-sonnet-4-5",
      providerId: "anthropic",
    });

    rerender(
      <ChatPane
        llmProviders={[]}
        modelSelection={selectedModel}
        onModelSelectionChange={onModelSelectionChange}
        workspaceRoot="/tmp/workspace"
      />,
    );
    fireEvent.change(screen.getByPlaceholderText("ワークスペースについて質問"), {
      target: { value: "モデルを変えて送信" },
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/chat/messages", {
        body: JSON.stringify({
          content: "モデルを変えて送信",
          conversationId: undefined,
          modelSelection: {
            modelId: "claude-sonnet-4-5",
            providerId: "anthropic",
          },
          workspaceRoot: "/tmp/workspace",
        }),
        headers: { accept: "application/x-ndjson", "content-type": "application/json" },
        method: "POST",
      });
    });
  });

  it("places the accessible icon submit button in the composer footer", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const input = await screen.findByPlaceholderText("ワークスペースについて質問");
    const form = input.closest("form");
    const footer = form?.querySelector(".chat-form-footer");
    const sendButton = screen.getByRole("button", { name: "送信" });

    expect(footer).not.toBeNull();
    expect(footer).toContainElement(sendButton);
    expect(sendButton).toHaveClass("send-action");
    expect(sendButton).toHaveTextContent(/^$/);
    const icon = sendButton.querySelector("svg.send-action-icon");
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("button", { name: "Tools" })).not.toBeInTheDocument();
    expect(screen.queryByText("⌘↵ to send")).not.toBeInTheDocument();
    expect(screen.queryByText("AI の回答は必ずしも正しいとは限りません。")).not.toBeInTheDocument();
  });

  it("submits the composer with the existing command-enter keyboard shortcut", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [],
              id: "conv-keyboard",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [
                {
                  content: "キーボード送信",
                  createdAt: "2026-05-09T00:01:00.000Z",
                  id: "msg-1",
                  role: "user",
                },
              ],
              title: "キーボード送信",
              updatedAt: "2026-05-09T00:01:00.000Z",
              workspaceId: "workspace",
            },
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );

    render(
      <ChatPane
        modelSelection={{ modelId: "deepseek-v4-pro", providerId: "deepseek" }}
        workspaceRoot="/tmp/workspace"
      />,
    );

    const input = await screen.findByPlaceholderText("ワークスペースについて質問");
    fireEvent.change(input, { target: { value: "キーボード送信" } });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/chat/messages", {
        body: JSON.stringify({
          content: "キーボード送信",
          conversationId: undefined,
          modelSelection: {
            modelId: "deepseek-v4-pro",
            providerId: "deepseek",
          },
          workspaceRoot: "/tmp/workspace",
        }),
        headers: { accept: "application/x-ndjson", "content-type": "application/json" },
        method: "POST",
      });
    });
  });

  it("inserts dropped editor text into the composer without submitting", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const input = await screen.findByPlaceholderText("ワークスペースについて質問") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "このコードを説明:\n" } });
    input.setSelectionRange("このコードを説明:\n".length, "このコードを説明:\n".length);

    fireEvent.drop(input, {
      dataTransfer: {
        getData: (type: string) => (type === "text/plain" ? "const value = 1;\nconsole.log(value);" : ""),
      },
    });

    expect(input).toHaveValue("このコードを説明:\nconst value = 1;\nconsole.log(value);");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("appends selected editor text requests to the composer without submitting", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );

    const { rerender } = render(
      <ChatPane
        appendedTextRequest={{ id: 1, text: "const value = 1;" }}
        workspaceRoot="/tmp/workspace"
      />,
    );

    const input = await screen.findByPlaceholderText("ワークスペースについて質問");
    expect(input).toHaveValue("const value = 1;");

    rerender(
      <ChatPane
        appendedTextRequest={{ id: 2, text: "console.log(value);" }}
        workspaceRoot="/tmp/workspace"
      />,
    );

    expect(input).toHaveValue("const value = 1;\nconsole.log(value);");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("renders streamed tool activity while the agent is still responding", async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `${JSON.stringify({
              activity: {
                detail: "実行中",
                label: "Grep runAgentLoop",
                status: "running",
                toolCallId: "grep-1",
                toolName: "Grep",
              },
              type: "tool-activity",
            })}\n`,
          ),
        );
        controller.enqueue(
          new TextEncoder().encode(
            `${JSON.stringify({
              activity: {
                detail: "3件",
                label: "Grep runAgentLoop",
                status: "completed",
                toolCallId: "grep-1",
                toolName: "Grep",
              },
              type: "tool-activity",
            })}\n${JSON.stringify({
              conversation: {
                createdAt: "2026-05-09T00:00:00.000Z",
                editProposals: [],
                id: "conv-4",
                lastOpenedAt: "2026-05-09T00:00:00.000Z",
                messages: [
                  {
                    content: "検索して",
                    createdAt: "2026-05-09T00:01:00.000Z",
                    id: "msg-1",
                    role: "user",
                  },
                  {
                    content: "検索しました。",
                    createdAt: "2026-05-09T00:01:01.000Z",
                    id: "msg-2",
                    role: "assistant",
                  },
                ],
                title: "検索して",
                toolActivities: [
                  {
                    createdAt: "2026-05-09T00:01:00.000Z",
                    detail: "3件",
                    id: "activity-1",
                    label: "Grep runAgentLoop",
                    status: "completed",
                    toolCallId: "grep-1",
                    toolName: "Grep",
                  },
                ],
                updatedAt: "2026-05-09T00:01:01.000Z",
                workspaceId: "workspace",
              },
              type: "conversation",
            })}\n`,
          ),
        );
        controller.close();
      },
    });
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(stream, {
          headers: { "content-type": "application/x-ndjson" },
          status: 200,
        }),
      );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    fireEvent.change(await screen.findByPlaceholderText("ワークスペースについて質問"), {
      target: { value: "検索して" },
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    expect(await screen.findByText("Grep runAgentLoop")).toBeInTheDocument();
    expect(await screen.findByText("検索しました。")).toBeInTheDocument();
    expect(screen.getByLabelText("Grep 完了")).toBeInTheDocument();
    expect(screen.getByText("Grep runAgentLoop").closest(".assistant-message")).not.toBeNull();
    expect(screen.queryByLabelText("ツールの進行状況")).not.toBeInTheDocument();
  });

  it("shows an accessible agent running indicator while waiting for the first stream event", async () => {
    let finishStream: (() => void) | undefined;
    const stream = new ReadableStream({
      start(controller) {
        finishStream = () => {
          controller.enqueue(
            new TextEncoder().encode(
              `${JSON.stringify({
                conversation: {
                  createdAt: "2026-05-09T00:00:00.000Z",
                  editProposals: [],
                  id: "conv-running",
                  lastOpenedAt: "2026-05-09T00:00:00.000Z",
                  messages: [
                    {
                      content: "待機表示",
                      createdAt: "2026-05-09T00:01:00.000Z",
                      id: "msg-1",
                      role: "user",
                    },
                    {
                      content: "完了しました。",
                      createdAt: "2026-05-09T00:01:01.000Z",
                      id: "msg-2",
                      role: "assistant",
                    },
                  ],
                  title: "待機表示",
                  toolActivities: [],
                  updatedAt: "2026-05-09T00:01:01.000Z",
                  workspaceId: "workspace",
                },
                type: "conversation",
              })}\n`,
            ),
          );
          controller.close();
        };
      },
    });
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(stream, {
          headers: { "content-type": "application/x-ndjson" },
          status: 200,
        }),
      );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    fireEvent.change(await screen.findByPlaceholderText("ワークスペースについて質問"), {
      target: { value: "待機表示" },
    });
    const sendButton = screen.getByRole("button", { name: "送信" });
    await waitFor(() => {
      expect(sendButton).not.toBeDisabled();
    });
    fireEvent.click(sendButton);

    const runningStatus = await screen.findByRole("status", { name: "AI応答生成中" });
    expect(runningStatus).toHaveTextContent("AIが応答を生成中");
    expect(runningStatus.querySelector("svg")).not.toBeNull();

    finishStream?.();

    expect(await screen.findByText("完了しました。")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("status", { name: "AI応答生成中" })).not.toBeInTheDocument();
    });
  });

  it("marks streamed tool running state with an icon and accessible status label", async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `${JSON.stringify({
              activity: {
                detail: "READMEを確認しています",
                label: "Read README.md",
                status: "running",
                toolCallId: "read-1",
                toolName: "Read",
              },
              type: "tool-activity",
            })}\n`,
          ),
        );
      },
    });
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(stream, {
          headers: { "content-type": "application/x-ndjson" },
          status: 200,
        }),
      );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    fireEvent.change(await screen.findByPlaceholderText("ワークスペースについて質問"), {
      target: { value: "READMEを読んで" },
    });
    const sendButton = screen.getByRole("button", { name: "送信" });
    await waitFor(() => {
      expect(sendButton).not.toBeDisabled();
    });
    fireEvent.click(sendButton);

    const toolStatus = await screen.findByLabelText("Read 実行中");
    expect(toolStatus).toHaveTextContent("running");
    expect(toolStatus.querySelector("svg")).not.toBeNull();
  });

  it("adds transient completion feedback only when a streamed tool changes from running to completed", async () => {
    let publishCompleted: (() => void) | undefined;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `${JSON.stringify({
              activity: {
                detail: "実行中",
                label: "Grep runAgentLoop",
                status: "running",
                toolCallId: "grep-1",
                toolName: "Grep",
              },
              type: "tool-activity",
            })}\n`,
          ),
        );
        publishCompleted = () => {
          controller.enqueue(
            new TextEncoder().encode(
              `${JSON.stringify({
                activity: {
                  detail: "2件",
                  label: "Grep runAgentLoop",
                  status: "completed",
                  toolCallId: "grep-1",
                  toolName: "Grep",
                },
                type: "tool-activity",
              })}\n`,
            ),
          );
        };
      },
    });
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ activeConversation: null, conversations: [], errors: [] }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(stream, {
          headers: { "content-type": "application/x-ndjson" },
          status: 200,
        }),
      );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    fireEvent.change(await screen.findByPlaceholderText("ワークスペースについて質問"), {
      target: { value: "検索して" },
    });
    const sendButton = screen.getByRole("button", { name: "送信" });
    await waitFor(() => {
      expect(sendButton).not.toBeDisabled();
    });
    fireEvent.click(sendButton);

    const runningStatus = await screen.findByLabelText("Grep 実行中");
    expect(runningStatus.closest(".tool-activity")).not.toHaveClass("has-completion-feedback");

    publishCompleted?.();

    const completedStatus = await screen.findByLabelText("Grep 完了");
    expect(completedStatus.closest(".tool-activity")).toHaveClass("has-completion-feedback");
    await waitFor(
      () => {
        expect(completedStatus.closest(".tool-activity")).not.toHaveClass("has-completion-feedback");
      },
      { timeout: 2200 },
    );
  });

  it("does not replay completion feedback for persisted tool activity", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          activeConversation: {
            createdAt: "2026-05-09T00:00:00.000Z",
            editProposals: [],
            id: "conv-persisted-activity",
            lastOpenedAt: "2026-05-09T00:00:00.000Z",
            messages: [
              {
                content: "確認して",
                createdAt: "2026-05-09T00:01:00.000Z",
                id: "user-1",
                role: "user",
              },
              {
                content: "確認しました。",
                createdAt: "2026-05-09T00:01:01.000Z",
                id: "assistant-1",
                role: "assistant",
              },
            ],
            title: "会話",
            toolActivities: [
              {
                assistantMessageId: "assistant-1",
                createdAt: "2026-05-09T00:01:00.500Z",
                detail: "1件",
                id: "activity-1",
                label: "Read README.md",
                status: "completed",
                toolCallId: "read-1",
                toolName: "Read",
              },
            ],
            updatedAt: "2026-05-09T00:01:01.000Z",
            workspaceId: "workspace",
          },
          conversations: [],
          errors: [],
        }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const completedStatus = await screen.findByLabelText("Read 完了");
    const completedActivity = completedStatus.closest(".tool-activity");
    expect(completedActivity).toHaveClass("is-completed");
    expect(completedActivity).not.toHaveClass("has-completion-feedback");
  });

  it("renders persisted tool activity inside the assistant message it belongs to", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          activeConversation: {
            createdAt: "2026-05-09T00:00:00.000Z",
            editProposals: [],
            id: "conv-activity",
            lastOpenedAt: "2026-05-09T00:00:00.000Z",
            messages: [
              {
                content: "最初の質問",
                createdAt: "2026-05-09T00:01:00.000Z",
                id: "user-1",
                role: "user",
              },
              {
                content: "最初の回答",
                createdAt: "2026-05-09T00:01:01.000Z",
                id: "assistant-1",
                role: "assistant",
              },
              {
                content: "次の質問",
                createdAt: "2026-05-09T00:02:00.000Z",
                id: "user-2",
                role: "user",
              },
              {
                content: "次の回答",
                createdAt: "2026-05-09T00:02:01.000Z",
                id: "assistant-2",
                role: "assistant",
              },
            ],
            title: "会話",
            toolActivities: [
              {
                assistantMessageId: "assistant-1",
                createdAt: "2026-05-09T00:01:00.500Z",
                detail: "1件",
                id: "activity-1",
                label: "Read README.md",
                status: "completed",
                toolCallId: "read-1",
                toolName: "Read",
              },
              {
                assistantMessageId: "assistant-2",
                createdAt: "2026-05-09T00:02:00.500Z",
                detail: "2件",
                id: "activity-2",
                label: "Grep runAgentLoop",
                status: "completed",
                toolCallId: "grep-1",
                toolName: "Grep",
              },
            ],
            updatedAt: "2026-05-09T00:02:01.000Z",
            workspaceId: "workspace",
          },
          conversations: [],
          errors: [],
        }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const firstAssistant = await screen.findByText("最初の回答");
    const secondAssistant = screen.getByText("次の回答");
    expect(firstAssistant.closest("article")).toHaveTextContent("Read README.md");
    expect(firstAssistant.closest("article")).not.toHaveTextContent("Grep runAgentLoop");
    expect(secondAssistant.closest("article")).toHaveTextContent("Grep runAgentLoop");
    expect(screen.queryByLabelText("ツールの進行状況")).not.toBeInTheDocument();
  });

  it("renders edit proposals inside the assistant message they belong to", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          activeConversation: {
            createdAt: "2026-05-09T00:00:00.000Z",
            editProposals: [
              {
                assistantMessageId: "assistant-1",
                createdAt: "2026-05-09T00:00:00.000Z",
                diff: "--- docs/new.md\n+++ docs/new.md\n@@\n+# New",
                id: "proposal-1",
                newText: "# New\n",
                oldText: "",
                operation: "create",
                path: "docs/new.md",
                status: "pending",
                title: "Create docs/new.md",
                updatedAt: "2026-05-09T00:00:00.000Z",
              },
            ],
            id: "conv-proposals",
            lastOpenedAt: "2026-05-09T00:00:00.000Z",
            messages: [
              {
                content: "作って",
                createdAt: "2026-05-09T00:01:00.000Z",
                id: "user-1",
                role: "user",
              },
              {
                content: "作成案です。",
                createdAt: "2026-05-09T00:01:01.000Z",
                id: "assistant-1",
                role: "assistant",
              },
            ],
            title: "会話",
            toolActivities: [],
            updatedAt: "2026-05-09T00:01:01.000Z",
            workspaceId: "workspace",
          },
          conversations: [],
          errors: [],
        }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const assistantMessage = (await screen.findByText("作成案です。")).closest(".assistant-message");
    expect(assistantMessage).not.toBeNull();
    expect(assistantMessage).toHaveTextContent("Create docs/new.md");
    expect(assistantMessage).toHaveTextContent("+++ docs/new.md");
    expect(screen.queryByLabelText("編集案")).not.toBeInTheDocument();
  });

  it("keeps tool activity and edit proposal diffs outside Markdown rendering", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          activeConversation: {
            createdAt: "2026-05-09T00:00:00.000Z",
            editProposals: [
              {
                assistantMessageId: "assistant-1",
                createdAt: "2026-05-09T00:00:00.000Z",
                diff: "--- note.md\n+++ note.md\n@@\n-# Old\n+# New",
                id: "proposal-1",
                newText: "# New",
                oldText: "# Old",
                operation: "edit",
                path: "note.md",
                status: "pending",
                title: "Edit note.md",
                updatedAt: "2026-05-09T00:00:00.000Z",
              },
            ],
            id: "conv-markdown-boundary",
            lastOpenedAt: "2026-05-09T00:00:00.000Z",
            messages: [
              {
                content: "## Assistant body",
                createdAt: "2026-05-09T00:01:01.000Z",
                id: "assistant-1",
                role: "assistant",
              },
            ],
            title: "会話",
            toolActivities: [
              {
                assistantMessageId: "assistant-1",
                createdAt: "2026-05-09T00:01:00.500Z",
                detail: "`not code`",
                id: "activity-1",
                label: "Read # heading.md",
                status: "completed",
                toolCallId: "read-1",
                toolName: "Read",
              },
            ],
            updatedAt: "2026-05-09T00:01:01.000Z",
            workspaceId: "workspace",
          },
          conversations: [],
          errors: [],
        }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    const assistantMessage = (await screen.findByRole("heading", { level: 2, name: "Assistant body" })).closest(
      ".assistant-message",
    );
    expect(assistantMessage).not.toBeNull();
    expect(assistantMessage?.querySelector(".tool-activity h3")).toHaveTextContent("Read # heading.md");
    expect(assistantMessage?.querySelector(".tool-activity code")).toBeNull();
    const diff = assistantMessage?.querySelector(".edit-proposal pre");
    expect(diff).toHaveTextContent("-# Old");
    expect(diff?.querySelector("h1")).toBeNull();
  });

  it("shows pending edit proposal diffs and sends apply requests one proposal at a time", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            activeConversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [
                {
                  createdAt: "2026-05-09T00:00:00.000Z",
                  diff: "--- note.txt\n+++ note.txt\n@@\n-old\n+new",
                  id: "proposal-1",
                  newText: "new",
                  oldText: "old",
                  path: "note.txt",
                  status: "pending",
                  title: "Edit note.txt",
                  updatedAt: "2026-05-09T00:00:00.000Z",
                },
                {
                  createdAt: "2026-05-09T00:00:00.000Z",
                  diff: "--- other.txt\n+++ other.txt\n@@\n-a\n+b",
                  id: "proposal-2",
                  newText: "b",
                  oldText: "a",
                  path: "other.txt",
                  status: "pending",
                  title: "Edit other.txt",
                  updatedAt: "2026-05-09T00:00:00.000Z",
                },
              ],
              id: "conv-1",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [],
              title: "会話 1",
              updatedAt: "2026-05-09T00:00:00.000Z",
              workspaceId: "workspace",
            },
            conversations: [],
            errors: [],
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [],
              id: "conv-1",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [],
              title: "会話 1",
              updatedAt: "2026-05-09T00:00:00.000Z",
              workspaceId: "workspace",
            },
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );

    render(
      <ChatPane
        dirtyPaths={[]}
        onAppliedEdit={() => undefined}
        workspaceRoot="/tmp/workspace"
      />,
    );

    expect(await screen.findByText("Edit note.txt")).toBeInTheDocument();
    expect(screen.getByText((text) => text.includes("-old"))).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Apply" })[0]);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/conversations", {
        body: JSON.stringify({
          action: "applyEditProposal",
          conversationId: "conv-1",
          dirtyPaths: [],
          proposalId: "proposal-1",
          workspaceRoot: "/tmp/workspace",
        }),
        headers: { "content-type": "application/json" },
        method: "PATCH",
      });
    });
  });

  it("shows pending directory create proposals and sends apply requests", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            activeConversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [
                {
                  createdAt: "2026-05-09T00:00:00.000Z",
                  diff: "--- /dev/null\n+++ docs/\n@@\n+directory: docs",
                  id: "proposal-1",
                  newText: "",
                  oldText: "",
                  operation: "createDirectory",
                  path: "docs",
                  status: "pending",
                  title: "Create directory docs",
                  updatedAt: "2026-05-09T00:00:00.000Z",
                },
              ],
              id: "conv-1",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [],
              title: "会話 1",
              updatedAt: "2026-05-09T00:00:00.000Z",
              workspaceId: "workspace",
            },
            conversations: [],
            errors: [],
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [
                {
                  createdAt: "2026-05-09T00:00:00.000Z",
                  diff: "--- /dev/null\n+++ docs/\n@@\n+directory: docs",
                  id: "proposal-1",
                  newText: "",
                  oldText: "",
                  operation: "createDirectory",
                  path: "docs",
                  status: "applied",
                  title: "Create directory docs",
                  updatedAt: "2026-05-09T00:00:01.000Z",
                },
              ],
              id: "conv-1",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [],
              title: "会話 1",
              updatedAt: "2026-05-09T00:00:01.000Z",
              workspaceId: "workspace",
            },
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );
    const onAppliedEdit = vi.fn();

    render(
      <ChatPane
        dirtyPaths={[]}
        onAppliedEdit={onAppliedEdit}
        workspaceRoot="/tmp/workspace"
      />,
    );

    expect(await screen.findByText("Create directory docs")).toBeInTheDocument();
    expect(screen.getByText((text) => text.includes("+++ docs/"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/conversations", {
        body: JSON.stringify({
          action: "applyEditProposal",
          conversationId: "conv-1",
          dirtyPaths: [],
          proposalId: "proposal-1",
          workspaceRoot: "/tmp/workspace",
        }),
        headers: { "content-type": "application/json" },
        method: "PATCH",
      });
      expect(onAppliedEdit).toHaveBeenCalledWith({
        operation: "createDirectory",
        path: "docs",
      });
    });
  });

  it("collapses an edit proposal after it is applied or rejected", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            activeConversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [
                {
                  assistantMessageId: "assistant-1",
                  createdAt: "2026-05-09T00:00:00.000Z",
                  diff: "--- note.txt\n+++ note.txt\n@@\n-old\n+new",
                  id: "proposal-1",
                  newText: "new",
                  oldText: "old",
                  path: "note.txt",
                  status: "pending",
                  title: "Edit note.txt",
                  updatedAt: "2026-05-09T00:00:00.000Z",
                },
              ],
              id: "conv-1",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [
                {
                  content: "編集案です。",
                  createdAt: "2026-05-09T00:00:00.000Z",
                  id: "assistant-1",
                  role: "assistant",
                },
              ],
              title: "会話 1",
              toolActivities: [],
              updatedAt: "2026-05-09T00:00:00.000Z",
              workspaceId: "workspace",
            },
            conversations: [],
            errors: [],
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation: {
              createdAt: "2026-05-09T00:00:00.000Z",
              editProposals: [
                {
                  assistantMessageId: "assistant-1",
                  createdAt: "2026-05-09T00:00:00.000Z",
                  diff: "--- note.txt\n+++ note.txt\n@@\n-old\n+new",
                  id: "proposal-1",
                  newText: "new",
                  oldText: "old",
                  path: "note.txt",
                  status: "applied",
                  title: "Edit note.txt",
                  updatedAt: "2026-05-09T00:00:01.000Z",
                },
              ],
              id: "conv-1",
              lastOpenedAt: "2026-05-09T00:00:00.000Z",
              messages: [
                {
                  content: "編集案です。",
                  createdAt: "2026-05-09T00:00:00.000Z",
                  id: "assistant-1",
                  role: "assistant",
                },
              ],
              title: "会話 1",
              toolActivities: [],
              updatedAt: "2026-05-09T00:00:01.000Z",
              workspaceId: "workspace",
            },
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        ),
      );

    render(<ChatPane dirtyPaths={[]} workspaceRoot="/tmp/workspace" />);

    expect(await screen.findByText((text) => text.includes("-old"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => {
      expect(screen.getByText("applied")).toBeInTheDocument();
      expect(screen.queryByText((text) => text.includes("-old"))).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    });
  });

  it("blocks apply for dirty editor files and prompts the user to save or discard", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          activeConversation: {
            createdAt: "2026-05-09T00:00:00.000Z",
            editProposals: [
              {
                createdAt: "2026-05-09T00:00:00.000Z",
                diff: "--- note.txt\n+++ note.txt\n@@\n-old\n+new",
                id: "proposal-1",
                newText: "new",
                oldText: "old",
                path: "note.txt",
                status: "pending",
                title: "Edit note.txt",
                updatedAt: "2026-05-09T00:00:00.000Z",
              },
            ],
            id: "conv-1",
            lastOpenedAt: "2026-05-09T00:00:00.000Z",
            messages: [],
            title: "会話 1",
            updatedAt: "2026-05-09T00:00:00.000Z",
            workspaceId: "workspace",
          },
          conversations: [],
          errors: [],
        }),
        { headers: { "content-type": "application/json" }, status: 200 },
      ),
    );

    render(
      <ChatPane
        dirtyPaths={["note.txt"]}
        onAppliedEdit={() => undefined}
        workspaceRoot="/tmp/workspace"
      />,
    );

    expect(await screen.findByRole("button", { name: "Apply" })).toBeDisabled();
    expect(screen.getByText("保存または破棄してからApplyしてください。")).toBeInTheDocument();
  });
});
