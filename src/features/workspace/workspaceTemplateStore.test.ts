import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  builtInWorkspaceTemplateId,
  deleteUserWorkspaceTemplate,
  listWorkspaceTemplates,
  saveUserWorkspaceTemplate,
  validateWorkspaceTemplateDefinition,
} from "./workspaceTemplateStore";

function tempDataRoot() {
  return mkdtempSync(path.join(tmpdir(), "simple-ai-agent-templates-"));
}

describe("workspace template store", () => {
  it("lists built-in and saved user templates", async () => {
    const dataRoot = tempDataRoot();

    try {
      const saved = await saveUserWorkspaceTemplate({
        dataRoot,
        template: {
          id: "daily-notes",
          items: [
            { kind: "directory", path: "notes" },
            { content: "# Today\n", kind: "file", path: "notes/today.md" },
          ],
          name: "Daily notes",
        },
      });
      const templates = await listWorkspaceTemplates({ dataRoot });

      expect(saved.source).toBe("user");
      expect(templates).toEqual([
        expect.objectContaining({
          id: builtInWorkspaceTemplateId,
          source: "built-in",
        }),
        saved,
      ]);
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
    }
  });

  it("saves and deletes user templates", async () => {
    const dataRoot = tempDataRoot();

    try {
      await saveUserWorkspaceTemplate({
        dataRoot,
        template: {
          id: "scratch",
          items: [{ content: "hello", kind: "file", path: "README.md" }],
          name: "Scratch",
        },
      });

      expect(await listWorkspaceTemplates({ dataRoot })).toHaveLength(2);

      await deleteUserWorkspaceTemplate({ dataRoot, templateId: "scratch" });

      expect(await listWorkspaceTemplates({ dataRoot })).toHaveLength(1);
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
    }
  });

  it.each([
    [
      "empty template name",
      {
        id: "bad-name",
        items: [],
        name: "   ",
      },
      "Template name is required",
    ],
    [
      "directory path deeper than one level",
      {
        id: "bad-directory",
        items: [{ kind: "directory", path: "docs/notes" }],
        name: "Bad directory",
      },
      "Directory template paths must be one segment",
    ],
    [
      "file path deeper than one directory",
      {
        id: "bad-file",
        items: [{ content: "", kind: "file", path: "docs/notes/today.md" }],
        name: "Bad file",
      },
      "File template paths must be at most two segments",
    ],
    [
      "hidden path segment",
      {
        id: "hidden-path",
        items: [{ content: "", kind: "file", path: ".env" }],
        name: "Hidden path",
      },
      "Hidden path segments are not allowed",
    ],
    [
      "null byte content",
      {
        id: "null-byte",
        items: [{ content: "bad\u0000content", kind: "file", path: "README.md" }],
        name: "Null byte",
      },
      "Template file content must be text",
    ],
  ])("rejects %s", (_caseName, template, message) => {
    expect(() => validateWorkspaceTemplateDefinition(template)).toThrow(message);
  });

  it("rejects editing or deleting the built-in template", async () => {
    const dataRoot = tempDataRoot();

    try {
      await expect(
        saveUserWorkspaceTemplate({
          dataRoot,
          template: {
            id: builtInWorkspaceTemplateId,
            items: [],
            name: "Edited built-in",
          },
        }),
      ).rejects.toThrow("Built-in templates cannot be edited");

      await expect(
        deleteUserWorkspaceTemplate({
          dataRoot,
          templateId: builtInWorkspaceTemplateId,
        }),
      ).rejects.toThrow("Built-in templates cannot be deleted");
    } finally {
      rmSync(dataRoot, { force: true, recursive: true });
    }
  });
});
