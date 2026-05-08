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
});
