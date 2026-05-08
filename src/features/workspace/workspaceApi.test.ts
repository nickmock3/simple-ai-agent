import { mkdtempSync, rmSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createWorkspaceApiHandler } from "./workspaceApi";

describe("workspace API", () => {
  it("returns the selected absolute workspace root", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-"));
    const handler = createWorkspaceApiHandler({
      selectDirectory: async () => root,
    });

    try {
      const response = await handler(new Request("http://localhost/api/workspace/select", { method: "POST" }));
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ workspaceRoot: await realpath(root) });
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("returns an error when native selection fails", async () => {
    const handler = createWorkspaceApiHandler({
      selectDirectory: async () => {
        throw new Error("Native picker unavailable");
      },
    });

    const response = await handler(new Request("http://localhost/api/workspace/select", { method: "POST" }));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      code: "workspace_selection_failed",
      message: "Native picker unavailable",
    });
  });
});
