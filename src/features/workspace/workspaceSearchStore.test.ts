import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { localWorkspaceSearchStore } from "./workspaceSearchStore";

function makeWorkspace(): string {
  const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-search-store-"));
  mkdirSync(path.join(root, "src"), { recursive: true });
  mkdirSync(path.join(root, "docs"), { recursive: true });
  return root;
}

describe("localWorkspaceSearchStore", () => {
  it("creates a workspace search context from a workspace root", async () => {
    const root = makeWorkspace();

    try {
      const resolvedRoot = realpathSync(root);
      await expect(localWorkspaceSearchStore.createContext(root)).resolves.toEqual({
        workspaceRoot: resolvedRoot,
      });
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("returns files and directories from glob searches with a 10 item limit", async () => {
    const root = makeWorkspace();
    mkdirSync(path.join(root, "src/empty"), { recursive: true });
    mkdirSync(path.join(root, "src/nested"), { recursive: true });
    writeFileSync(path.join(root, "src/app.txt"), "text\n");
    writeFileSync(path.join(root, "src/nested/file.txt"), "text\n");

    try {
      const context = await localWorkspaceSearchStore.createContext(root);
      const result = await localWorkspaceSearchStore.glob(context, { pattern: "src/**" });

      expect(result).toMatchObject({
        limit: 10,
        truncated: false,
      });
      expect(result.matches).toEqual([
        "src/app.txt",
        "src/empty",
        "src/nested",
        "src/nested/file.txt",
      ]);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("returns exact grep matches with line numbers and truncation", async () => {
    const root = makeWorkspace();
    for (let index = 0; index < 12; index += 1) {
      writeFileSync(path.join(root, `src/file-${index}.txt`), `alpha match ${index}\n`);
    }

    try {
      const context = await localWorkspaceSearchStore.createContext(root);
      const result = await localWorkspaceSearchStore.grep(context, { query: "alpha" });

      expect(result.matches).toHaveLength(10);
      expect(result.limit).toBe(10);
      expect(result.truncated).toBe(true);
      expect(result.matches[0]).toMatchObject({
        line: expect.stringContaining("alpha"),
        lineNumber: 1,
      });
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("ranks natural-language search snippets from local rg results", async () => {
    const root = makeWorkspace();
    writeFileSync(path.join(root, "docs/agent.md"), "The agent can read files and grep text.\n");
    writeFileSync(path.join(root, "docs/other.md"), "Unrelated content.\n");

    try {
      const context = await localWorkspaceSearchStore.createContext(root);
      const result = await localWorkspaceSearchStore.search(context, {
        query: "How does the agent grep files?",
      });

      expect(result.results[0]).toMatchObject({
        path: "docs/agent.md",
        lineNumber: 1,
      });
      expect(result.results[0].snippet).toContain("agent");
      expect(result.results).toHaveLength(1);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("does not return symlinked directories that escape the workspace", async () => {
    const root = makeWorkspace();
    const outsideDir = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-search-store-outside-"));
    writeFileSync(path.join(outsideDir, "outside.txt"), "outside\n");
    symlinkSync(outsideDir, path.join(root, "src/outside-link"));

    try {
      const context = await localWorkspaceSearchStore.createContext(root);
      const result = await localWorkspaceSearchStore.glob(context, { pattern: "src/**" });

      expect(result.matches).not.toContain("src/outside-link");
      expect(result.matches).not.toContain("src/outside-link/outside.txt");
    } finally {
      rmSync(outsideDir, { force: true, recursive: true });
      rmSync(root, { force: true, recursive: true });
    }
  });
});
