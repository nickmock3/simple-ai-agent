import { closeSync, existsSync, mkdtempSync, mkdirSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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

  it("applies the built-in new workspace template without overwriting existing files", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-template-"));
    const handler = createWorkspaceApiHandler({
      selectDirectory: async () => root,
    });

    try {
      const response = await handler(
        new Request("http://localhost/api/workspace/template", {
          body: JSON.stringify({ workspaceRoot: root }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({
        createdDirectories: ["notes", "tasks", "tasks/open", "tasks/done"],
        createdFiles: ["AGENTS.md"],
        skippedExisting: [],
        workspaceRoot: await realpath(root),
      });
      expect(readFileSync(path.join(root, "AGENTS.md"), "utf8")).toContain("# AGENTS.md");
      expect(existsSync(path.join(root, "notes"))).toBe(true);

      const conflictResponse = await handler(
        new Request("http://localhost/api/workspace/template", {
          body: JSON.stringify({ workspaceRoot: root }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );
      const conflictBody = await conflictResponse.json();

      expect(conflictResponse.status).toBe(409);
      expect(conflictBody).toEqual({
        code: "workspace_selection_failed",
        message: "Template target already exists: AGENTS.md",
      });
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("rejects unsafe template targets when an existing ancestor escapes through a symlink", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-template-"));
    const outside = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-template-outside-"));
    symlinkSync(outside, path.join(root, "tasks"));
    const handler = createWorkspaceApiHandler({
      selectDirectory: async () => root,
    });

    try {
      const response = await handler(
        new Request("http://localhost/api/workspace/template", {
          body: JSON.stringify({ workspaceRoot: root }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body).toEqual({
        code: "workspace_selection_failed",
        message: "Path escapes the workspace",
      });
      expect(existsSync(path.join(outside, "open"))).toBe(false);
    } finally {
      rmSync(root, { force: true, recursive: true });
      rmSync(outside, { force: true, recursive: true });
    }
  });

  it("rejects invalid template payloads and non-directory roots", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-template-"));
    const filePath = path.join(root, "not-a-directory.txt");
    writeFileSync(filePath, "not a directory");
    const handler = createWorkspaceApiHandler({
      selectDirectory: async () => root,
    });

    try {
      const invalidPayloadResponse = await handler(
        new Request("http://localhost/api/workspace/template", {
          body: JSON.stringify({ workspaceRoot: "../outside" }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );
      const nonDirectoryResponse = await handler(
        new Request("http://localhost/api/workspace/template", {
          body: JSON.stringify({ workspaceRoot: filePath }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );

      expect(invalidPayloadResponse.status).toBe(400);
      expect(await invalidPayloadResponse.json()).toEqual({
        code: "workspace_selection_failed",
        message: "Workspace path must be absolute",
      });
      expect(nonDirectoryResponse.status).toBe(400);
      expect(await nonDirectoryResponse.json()).toEqual({
        code: "workspace_selection_failed",
        message: "Workspace path must be a directory",
      });
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });
});
