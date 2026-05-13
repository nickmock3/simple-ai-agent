import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { localWorkspaceFileStore } from "./workspaceFileStore";

describe("localWorkspaceFileStore", () => {
  it("reads, writes, creates, renames, deletes, and lists workspace-relative files", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-store-"));
    mkdirSync(path.join(root, "docs"), { recursive: true });
    writeFileSync(path.join(root, "docs/note.md"), "before", "utf8");

    try {
      const context = await localWorkspaceFileStore.createContext(root);

      await expect(
        localWorkspaceFileStore.readTextFile(context, "docs/note.md"),
      ).resolves.toMatchObject({
        content: "before",
        path: "docs/note.md",
        truncated: false,
      });

      await localWorkspaceFileStore.saveTextFile(
        context,
        "docs/note.md",
        "after",
      );
      await localWorkspaceFileStore.createDirectory(context, "new");
      await localWorkspaceFileStore.createFile(
        context,
        "new/file.txt",
        "created",
      );
      await localWorkspaceFileStore.rename(
        context,
        "new/file.txt",
        "new/renamed.txt",
      );
      await localWorkspaceFileStore.delete(context, "docs/note.md");

      const tree = await localWorkspaceFileStore.getFileTree(context, {
        filter: "",
        includeNoisyDirectories: false,
        limit: 100,
      });

      expect(readFileSync(path.join(root, "new/renamed.txt"), "utf8")).toBe(
        "created",
      );
      expect(existsSync(path.join(root, "docs/note.md"))).toBe(false);
      expect(tree.items).toContainEqual({ kind: "directory", path: "new" });
      expect(tree.items).toContainEqual({
        kind: "file",
        path: "new/renamed.txt",
      });
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("keeps local filesystem safety checks inside the store boundary", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-store-"));
    const outside = mkdtempSync(
      path.join(tmpdir(), "simple-ai-agent-outside-"),
    );
    writeFileSync(
      path.join(root, "binary.dat"),
      Buffer.from([0x61, 0x00, 0x62]),
    );
    writeFileSync(path.join(outside, "outside.txt"), "outside", "utf8");
    symlinkSync(path.join(outside, "outside.txt"), path.join(root, "link.txt"));

    try {
      const context = await localWorkspaceFileStore.createContext(root);

      await expect(
        localWorkspaceFileStore.readTextFile(context, "binary.dat"),
      ).rejects.toThrow(/binary/i);
      await expect(
        localWorkspaceFileStore.readTextFile(context, "link.txt"),
      ).rejects.toThrow(/escape/i);
      await expect(
        localWorkspaceFileStore.saveTextFile(
          context,
          ".private/note.txt",
          "hidden",
        ),
      ).rejects.toThrow(/hidden/i);
      await expect(
        localWorkspaceFileStore.createFile(context, "../outside.txt", "escape"),
      ).rejects.toThrow(/workspace/i);
    } finally {
      rmSync(root, { force: true, recursive: true });
      rmSync(outside, { force: true, recursive: true });
    }
  });
});
