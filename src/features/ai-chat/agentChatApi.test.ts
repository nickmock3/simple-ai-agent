import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createAgentChatApiHandler } from "./agentChatApi";
import { createConversation } from "./conversationHistory";

function request(url: URL, init?: RequestInit) {
  return new Request(url, init);
}

describe("agent chat API", () => {
  it("stores the user message, runs the agent, and stores the assistant reply", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-chat-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const conversation = await createConversation({ dataRoot, workspaceRoot });
    const runAgentLoop = vi.fn(async function* () {
      yield { text: "了解しました。", type: "text-delta" as const };
      yield { text: "ファイルを確認します。", type: "text-delta" as const };
      yield { finishReason: "stop", totalUsage: { totalTokens: 12 }, type: "finish" as const };
    });
    const handler = createAgentChatApiHandler({
      dataRoot,
      modelProvider: { getLanguageModel: vi.fn() },
      runAgentLoop,
    });

    try {
      const response = await handler(
        request(new URL("http://localhost/api/chat/messages"), {
          body: JSON.stringify({
            content: "READMEを見て",
            conversationId: conversation.id,
            workspaceRoot,
          }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.conversation.messages.map((message: { content: string; role: string }) => ({
        content: message.content,
        role: message.role,
      }))).toEqual([
        { content: "READMEを見て", role: "user" },
        { content: "了解しました。ファイルを確認します。", role: "assistant" },
      ]);
      expect(runAgentLoop).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: [{ content: "READMEを見て", role: "user" }],
          workspaceRoot,
        }),
      );
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("persists Edit tool results as pending edit proposals", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-chat-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    mkdirSync(workspaceRoot, { recursive: true });
    writeFileSync(path.join(workspaceRoot, "note.txt"), "old", "utf8");
    const conversation = await createConversation({ dataRoot, workspaceRoot });
    const runAgentLoop = vi.fn(async function* () {
      yield {
        output: {
          diff: "--- note.txt\n+++ note.txt\n@@\n-old\n+new",
          newText: "new",
          oldText: "old",
          path: "note.txt",
          title: "Edit note.txt",
        },
        toolCallId: "call-1",
        toolName: "Edit",
        type: "tool-result" as const,
      };
      yield { text: "編集案を作成しました。", type: "text-delta" as const };
    });
    const handler = createAgentChatApiHandler({
      dataRoot,
      modelProvider: { getLanguageModel: vi.fn() },
      runAgentLoop,
    });

    try {
      const response = await handler(
        request(new URL("http://localhost/api/chat/messages"), {
          body: JSON.stringify({
            content: "note.txtを直して",
            conversationId: conversation.id,
            workspaceRoot,
          }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.conversation.editProposals).toHaveLength(1);
      expect(body.conversation.editProposals[0]).toMatchObject({
        newText: "new",
        oldText: "old",
        path: "note.txt",
        status: "pending",
      });
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("persists Create tool results as pending create proposals", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-chat-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const conversation = await createConversation({ dataRoot, workspaceRoot });
    const runAgentLoop = vi.fn(async function* () {
      yield {
        output: {
          diff: "--- /dev/null\n+++ docs/new.md\n@@\n+# New file",
          newText: "# New file\n",
          oldText: "",
          operation: "create",
          path: "docs/new.md",
          title: "Create docs/new.md",
        },
        toolCallId: "call-1",
        toolName: "Create",
        type: "tool-result" as const,
      };
      yield { text: "新規ファイル作成案を作成しました。", type: "text-delta" as const };
    });
    const handler = createAgentChatApiHandler({
      dataRoot,
      modelProvider: { getLanguageModel: vi.fn() },
      runAgentLoop,
    });

    try {
      const response = await handler(
        request(new URL("http://localhost/api/chat/messages"), {
          body: JSON.stringify({
            content: "docs/new.mdを作って",
            conversationId: conversation.id,
            workspaceRoot,
          }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.conversation.editProposals).toHaveLength(1);
      expect(body.conversation.editProposals[0]).toMatchObject({
        newText: "# New file\n",
        oldText: "",
        operation: "create",
        path: "docs/new.md",
        status: "pending",
      });
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("persists CreateDirectory tool results as pending directory proposals", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-chat-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const conversation = await createConversation({ dataRoot, workspaceRoot });
    const runAgentLoop = vi.fn(async function* () {
      yield {
        output: {
          diff: "--- /dev/null\n+++ docs/\n@@\n+directory: docs",
          newText: "",
          oldText: "",
          operation: "createDirectory",
          path: "docs",
          title: "Create directory docs",
        },
        toolCallId: "call-1",
        toolName: "CreateDirectory",
        type: "tool-result" as const,
      };
      yield { text: "ディレクトリ作成案を作成しました。", type: "text-delta" as const };
    });
    const handler = createAgentChatApiHandler({
      dataRoot,
      modelProvider: { getLanguageModel: vi.fn() },
      runAgentLoop,
    });

    try {
      const response = await handler(
        request(new URL("http://localhost/api/chat/messages"), {
          body: JSON.stringify({
            content: "docsディレクトリを作って",
            conversationId: conversation.id,
            workspaceRoot,
          }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.conversation.editProposals).toHaveLength(1);
      expect(body.conversation.editProposals[0]).toMatchObject({
        newText: "",
        oldText: "",
        operation: "createDirectory",
        path: "docs",
        status: "pending",
      });
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("streams tool activity events before the final conversation when NDJSON is requested", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-chat-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const conversation = await createConversation({ dataRoot, workspaceRoot });
    const runAgentLoop = vi.fn(async function* () {
      yield {
        input: { path: "README.md" },
        toolCallId: "call-1",
        toolName: "Read",
        type: "tool-call" as const,
      };
      yield {
        output: { content: "raw file content that should not be streamed", path: "README.md" },
        toolCallId: "call-1",
        toolName: "Read",
        type: "tool-result" as const,
      };
      yield { text: "読みました。", type: "text-delta" as const };
    });
    const handler = createAgentChatApiHandler({
      dataRoot,
      modelProvider: { getLanguageModel: vi.fn() },
      runAgentLoop,
    });

    try {
      const response = await handler(
        request(new URL("http://localhost/api/chat/messages"), {
          body: JSON.stringify({
            content: "READMEを見て",
            conversationId: conversation.id,
            workspaceRoot,
          }),
          headers: {
            accept: "application/x-ndjson",
            "content-type": "application/json",
          },
          method: "POST",
        }),
      );
      const text = await response.text();
      const events = text.trim().split("\n").map((line) => JSON.parse(line));

      expect(response.headers.get("content-type")).toContain("application/x-ndjson");
      expect(events).toEqual([
        {
          activity: expect.objectContaining({
            label: "Read README.md",
            status: "running",
            toolCallId: "call-1",
            toolName: "Read",
          }),
          type: "tool-activity",
        },
        {
          activity: expect.objectContaining({
            label: "Read README.md",
            status: "completed",
          }),
          type: "tool-activity",
        },
        { text: "読みました。", type: "text-delta" },
        { conversation: expect.objectContaining({ id: conversation.id }), type: "conversation" },
      ]);
      expect(text).not.toContain("raw file content");
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("associates persisted tool activity with the assistant message from the same response", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-chat-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const conversation = await createConversation({ dataRoot, workspaceRoot });
    const runAgentLoop = vi.fn(async function* () {
      yield {
        input: { query: "runAgentLoop" },
        toolCallId: "grep-1",
        toolName: "Grep",
        type: "tool-call" as const,
      };
      yield {
        output: { matches: [{ line: "hidden raw result", path: "src/a.ts" }] },
        toolCallId: "grep-1",
        toolName: "Grep",
        type: "tool-result" as const,
      };
      yield { text: "検索しました。", type: "text-delta" as const };
    });
    const handler = createAgentChatApiHandler({
      dataRoot,
      modelProvider: { getLanguageModel: vi.fn() },
      runAgentLoop,
    });

    try {
      const response = await handler(
        request(new URL("http://localhost/api/chat/messages"), {
          body: JSON.stringify({
            content: "検索して",
            conversationId: conversation.id,
            workspaceRoot,
          }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();
      const assistantMessage = body.conversation.messages.find(
        (message: { role: string }) => message.role === "assistant",
      );

      expect(response.status).toBe(200);
      expect(assistantMessage).toMatchObject({
        content: "検索しました。",
        id: expect.any(String),
      });
      expect(body.conversation.toolActivities).toEqual([
        expect.objectContaining({
          assistantMessageId: assistantMessage.id,
          label: "Grep runAgentLoop",
          status: "completed",
          toolCallId: "grep-1",
          toolName: "Grep",
        }),
      ]);
      expect(JSON.stringify(body.conversation.toolActivities)).not.toContain("hidden raw result");
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("associates persisted edit proposals with the assistant message from the same response", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-chat-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const conversation = await createConversation({ dataRoot, workspaceRoot });
    const runAgentLoop = vi.fn(async function* () {
      yield {
        output: {
          diff: "--- /dev/null\n+++ docs/new.md\n@@\n+# New file",
          newText: "# New file\n",
          oldText: "",
          operation: "create",
          path: "docs/new.md",
          title: "Create docs/new.md",
        },
        toolCallId: "call-1",
        toolName: "Create",
        type: "tool-result" as const,
      };
      yield { text: "作成案を用意しました。", type: "text-delta" as const };
    });
    const handler = createAgentChatApiHandler({
      dataRoot,
      modelProvider: { getLanguageModel: vi.fn() },
      runAgentLoop,
    });

    try {
      const response = await handler(
        request(new URL("http://localhost/api/chat/messages"), {
          body: JSON.stringify({
            content: "docs/new.mdを作って",
            conversationId: conversation.id,
            workspaceRoot,
          }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();
      const assistantMessage = body.conversation.messages.find(
        (message: { role: string }) => message.role === "assistant",
      );

      expect(response.status).toBe(200);
      expect(body.conversation.editProposals).toEqual([
        expect.objectContaining({
          assistantMessageId: assistantMessage.id,
          operation: "create",
          path: "docs/new.md",
          status: "pending",
        }),
      ]);
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });
});
