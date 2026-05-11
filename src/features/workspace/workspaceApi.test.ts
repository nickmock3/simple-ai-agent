import { closeSync, mkdtempSync, openSync, rmSync } from "node:fs";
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

  it("validates a stored absolute workspace root with the same resolver", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-"));
    const handler = createWorkspaceApiHandler({
      selectDirectory: async () => {
        throw new Error("should not open picker");
      },
    });

    try {
      const response = await handler(
        new Request("http://localhost/api/workspace/validate", {
          body: JSON.stringify({ workspaceRoot: root }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ workspaceRoot: await realpath(root) });
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("rejects invalid stored workspace roots", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-"));
    const filePath = path.join(root, "not-a-directory.txt");
    closeSync(openSync(filePath, "w"));
    const handler = createWorkspaceApiHandler({
      selectDirectory: async () => root,
    });

    try {
      const response = await handler(
        new Request("http://localhost/api/workspace/validate", {
          body: JSON.stringify({ workspaceRoot: filePath }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body).toEqual({
        code: "workspace_selection_failed",
        message: "Workspace path must be a directory",
      });
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });
});
