import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  appendConversationEditProposal,
  appendConversationMessage,
  createConversation,
  listConversations,
  workspaceIdForRoot,
} from "./conversationHistory";

describe("conversation history", () => {
  it("stores conversations under the workspace id with timestamped messages", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-history-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));

    try {
      const created = await createConversation({ dataRoot, workspaceRoot });
      const updated = await appendConversationMessage({
        content: "調査してください",
        conversationId: created.id,
        dataRoot,
        role: "user",
        workspaceRoot,
      });

      const workspaceId = workspaceIdForRoot(realpathSync(workspaceRoot));
      const files = await readdir(path.join(dataRoot, "conversations", workspaceId));
      const saved = JSON.parse(
        await readFile(
          path.join(dataRoot, "conversations", workspaceId, `${created.id}.json`),
          "utf8",
        ),
      );

      expect(files).toEqual([`${created.id}.json`]);
      expect(updated.messages).toMatchObject([
        {
          content: "調査してください",
          role: "user",
        },
      ]);
      expect(saved.messages[0].createdAt).toEqual(expect.any(String));
      expect(saved.updatedAt).toEqual(updated.updatedAt);
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("stores edit proposals with timestamps", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-history-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));

    try {
      writeFileSync(path.join(workspaceRoot, "README.md"), "before old after", "utf8");
      const created = await createConversation({ dataRoot, workspaceRoot });
      const updated = await appendConversationEditProposal({
        conversationId: created.id,
        dataRoot,
        newText: "new",
        oldText: "old",
        path: "README.md",
        workspaceRoot,
      });

      expect(updated.editProposals).toMatchObject([
        {
          diff: "--- README.md\n+++ README.md\n@@\n-old\n+new",
          newText: "new",
          oldText: "old",
          path: "README.md",
          status: "pending",
          title: "Edit README.md",
        },
      ]);
      expect(updated.editProposals[0]?.createdAt).toEqual(expect.any(String));
      expect(updated.editProposals[0]?.updatedAt).toEqual(expect.any(String));
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("returns valid conversations and reports corrupt history files as recoverable errors", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-history-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));

    try {
      const first = await createConversation({ dataRoot, workspaceRoot });
      await createConversation({ dataRoot, workspaceRoot });

      const workspaceId = workspaceIdForRoot(realpathSync(workspaceRoot));
      mkdirSync(path.join(dataRoot, "conversations", workspaceId), { recursive: true });
      writeFileSync(
        path.join(dataRoot, "conversations", workspaceId, "broken.json"),
        JSON.stringify({ id: "broken", messages: "invalid" }),
      );

      const result = await listConversations({ dataRoot, workspaceRoot });

      expect(result.conversations).toHaveLength(2);
      expect(result.conversations[0].updatedAt >= first.updatedAt).toBe(true);
      expect(result.errors).toEqual([
        {
          fileName: "broken.json",
          message: "Invalid conversation history file",
        },
      ]);
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });
});
