import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
});
