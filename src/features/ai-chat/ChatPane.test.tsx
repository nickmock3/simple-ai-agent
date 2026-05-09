import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
      expect(screen.getByText("新規会話")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenLastCalledWith("/api/conversations", {
      body: JSON.stringify({ workspaceRoot: "/tmp/workspace" }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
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

    render(<ChatPane workspaceRoot="/tmp/workspace" />);

    fireEvent.change(await screen.findByPlaceholderText("ワークスペースについて質問"), {
      target: { value: "質問です" },
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    expect(await screen.findByText("回答です")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/chat/messages", {
      body: JSON.stringify({
        content: "質問です",
        conversationId: undefined,
        workspaceRoot: "/tmp/workspace",
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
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
