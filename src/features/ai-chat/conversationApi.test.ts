import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createConversationApiHandler } from "./conversationApi";
import { workspaceIdForRoot } from "./conversationHistory";

function request(url: URL, init?: RequestInit) {
  return new Request(url, init);
}

describe("conversation API", () => {
  it("creates and lists workspace conversations", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const handler = createConversationApiHandler({ dataRoot });

    try {
      const createResponse = await handler(
        request(new URL("http://localhost/api/conversations"), {
          body: JSON.stringify({ workspaceRoot }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }),
      );
      const created = await createResponse.json();

      const listUrl = new URL("http://localhost/api/conversations");
      listUrl.searchParams.set("workspaceRoot", workspaceRoot);
      const listResponse = await handler(request(listUrl));
      const listed = await listResponse.json();

      expect(createResponse.status).toBe(201);
      expect(listResponse.status).toBe(200);
      expect(listed.activeConversation.id).toBe(created.conversation.id);
      expect(listed.conversations).toHaveLength(1);
      expect(listed.errors).toEqual([]);
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("keeps corrupt files recoverable when listing conversations", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const handler = createConversationApiHandler({ dataRoot });

    try {
      const workspaceId = workspaceIdForRoot(realpathSync(workspaceRoot));
      mkdirSync(path.join(dataRoot, "conversations", workspaceId), { recursive: true });
      writeFileSync(
        path.join(dataRoot, "conversations", workspaceId, "broken.json"),
        "{not-json",
        "utf8",
      );

      const listUrl = new URL("http://localhost/api/conversations");
      listUrl.searchParams.set("workspaceRoot", workspaceRoot);
      const response = await handler(request(listUrl));
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.conversations).toEqual([]);
      expect(body.errors).toEqual([
        { fileName: "broken.json", message: "Invalid conversation history file" },
      ]);
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("appends multiple edit proposals and applies one at a time", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const handler = createConversationApiHandler({ dataRoot });

    try {
      const filePath = path.join(workspaceRoot, "note.txt");
      writeFileSync(filePath, "alpha beta gamma", "utf8");

      const createResponse = await handler(
        request(new URL("http://localhost/api/conversations"), {
          body: JSON.stringify({ workspaceRoot }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }),
      );
      const created = await createResponse.json();

      for (const [oldText, newText] of [
        ["alpha", "ALPHA"],
        ["gamma", "GAMMA"],
      ]) {
        const appendResponse = await handler(
          request(new URL("http://localhost/api/conversations"), {
            body: JSON.stringify({
              action: "appendEditProposal",
              conversationId: created.conversation.id,
              newText,
              oldText,
              path: "note.txt",
              workspaceRoot,
            }),
            headers: { "content-type": "application/json" },
            method: "PATCH",
          }),
        );
        expect(appendResponse.status).toBe(200);
      }

      const listUrl = new URL("http://localhost/api/conversations");
      listUrl.searchParams.set("workspaceRoot", workspaceRoot);
      const listed = await (await handler(request(listUrl))).json();
      expect(listed.activeConversation.editProposals).toHaveLength(2);

      const applyResponse = await handler(
        request(new URL("http://localhost/api/conversations"), {
          body: JSON.stringify({
            action: "applyEditProposal",
            conversationId: created.conversation.id,
            dirtyPaths: [],
            proposalId: listed.activeConversation.editProposals[0].id,
            workspaceRoot,
          }),
          headers: { "content-type": "application/json" },
          method: "PATCH",
        }),
      );
      const applied = await applyResponse.json();

      expect(applyResponse.status).toBe(200);
      expect(applied.conversation.editProposals.map((item: { status: string }) => item.status)).toEqual([
        "applied",
        "pending",
      ]);
      expect(readFileSync(filePath, "utf8")).toBe("ALPHA beta gamma");
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });

  it("marks an edit proposal as rejected", async () => {
    const dataRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-api-"));
    const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-workspace-"));
    const handler = createConversationApiHandler({ dataRoot });

    try {
      writeFileSync(path.join(workspaceRoot, "note.txt"), "old", "utf8");
      const created = await (
        await handler(
          request(new URL("http://localhost/api/conversations"), {
            body: JSON.stringify({ workspaceRoot }),
            headers: { "content-type": "application/json" },
            method: "POST",
          }),
        )
      ).json();
      const withProposal = await (
        await handler(
          request(new URL("http://localhost/api/conversations"), {
            body: JSON.stringify({
              action: "appendEditProposal",
              conversationId: created.conversation.id,
              newText: "new",
              oldText: "old",
              path: "note.txt",
              workspaceRoot,
            }),
            headers: { "content-type": "application/json" },
            method: "PATCH",
          }),
        )
      ).json();

      const rejectResponse = await handler(
        request(new URL("http://localhost/api/conversations"), {
          body: JSON.stringify({
            action: "rejectEditProposal",
            conversationId: created.conversation.id,
            proposalId: withProposal.conversation.editProposals[0].id,
            workspaceRoot,
          }),
          headers: { "content-type": "application/json" },
          method: "PATCH",
        }),
      );
      const rejected = await rejectResponse.json();

      expect(rejectResponse.status).toBe(200);
      expect(rejected.conversation.editProposals[0].status).toBe("rejected");
      expect(readFileSync(path.join(workspaceRoot, "note.txt"), "utf8")).toBe("old");
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
      rmSync(workspaceRoot, { force: true, recursive: true });
    }
  });
});
