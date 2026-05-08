import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyEditProposal,
  createEditProposalForWorkspace,
  rejectEditProposal,
} from "./editProposalService";

function createWorkspace() {
  const workspaceRoot = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-edit-"));
  return {
    cleanup: () => rmSync(workspaceRoot, { force: true, recursive: true }),
    workspaceRoot,
  };
}

describe("edit proposal service", () => {
  it("creates a pending proposal for a single exact replacement without writing the file", async () => {
    const workspace = createWorkspace();
    try {
      const filePath = path.join(workspace.workspaceRoot, "note.txt");
      writeFileSync(filePath, "hello old text\n", "utf8");

      const proposal = await createEditProposalForWorkspace({
        newText: "new text",
        oldText: "old text",
        path: "note.txt",
        workspaceRoot: workspace.workspaceRoot,
      });

      expect(proposal.status).toBe("pending");
      expect(proposal.diff).toContain("-old text");
      expect(proposal.diff).toContain("+new text");
      expect(readFileSync(filePath, "utf8")).toBe("hello old text\n");
    } finally {
      workspace.cleanup();
    }
  });

  it("rejects ambiguous replacements", async () => {
    const workspace = createWorkspace();
    try {
      writeFileSync(path.join(workspace.workspaceRoot, "note.txt"), "same\nsame\n", "utf8");

      await expect(
        createEditProposalForWorkspace({
          newText: "changed",
          oldText: "same",
          path: "note.txt",
          workspaceRoot: workspace.workspaceRoot,
        }),
      ).rejects.toThrow("exactly once");
    } finally {
      workspace.cleanup();
    }
  });

  it("rejects proposals and apply attempts for hidden path segments", async () => {
    const workspace = createWorkspace();
    try {
      mkdirSync(path.join(workspace.workspaceRoot, ".hidden"));
      writeFileSync(path.join(workspace.workspaceRoot, ".hidden", "note.txt"), "old", "utf8");

      await expect(
        createEditProposalForWorkspace({
          newText: "new",
          oldText: "old",
          path: ".hidden/note.txt",
          workspaceRoot: workspace.workspaceRoot,
        }),
      ).rejects.toThrow("Hidden path segments");

      await expect(
        applyEditProposal({
          dirtyPaths: [],
          proposal: {
            createdAt: "2026-05-09T00:00:00.000Z",
            diff: "",
            id: "proposal-1",
            newText: "new",
            oldText: "old",
            path: ".hidden/note.txt",
            status: "pending",
            title: "Edit .hidden/note.txt",
            updatedAt: "2026-05-09T00:00:00.000Z",
          },
          workspaceRoot: workspace.workspaceRoot,
        }),
      ).rejects.toThrow("Hidden path segments");
    } finally {
      workspace.cleanup();
    }
  });

  it("applies one pending proposal after re-reading the file", async () => {
    const workspace = createWorkspace();
    try {
      const filePath = path.join(workspace.workspaceRoot, "note.txt");
      writeFileSync(filePath, "before old after", "utf8");

      const result = await applyEditProposal({
        dirtyPaths: [],
        proposal: {
          createdAt: "2026-05-09T00:00:00.000Z",
          diff: "",
          id: "proposal-1",
          newText: "new",
          oldText: "old",
          path: "note.txt",
          status: "pending",
          title: "Edit note.txt",
          updatedAt: "2026-05-09T00:00:00.000Z",
        },
        workspaceRoot: workspace.workspaceRoot,
      });

      expect(result.status).toBe("applied");
      expect(readFileSync(filePath, "utf8")).toBe("before new after");
    } finally {
      workspace.cleanup();
    }
  });

  it("reports conflict when the old text no longer matches at apply time", async () => {
    const workspace = createWorkspace();
    try {
      writeFileSync(path.join(workspace.workspaceRoot, "note.txt"), "changed elsewhere", "utf8");

      const result = await applyEditProposal({
        dirtyPaths: [],
        proposal: {
          createdAt: "2026-05-09T00:00:00.000Z",
          diff: "",
          id: "proposal-1",
          newText: "new",
          oldText: "old",
          path: "note.txt",
          status: "pending",
          title: "Edit note.txt",
          updatedAt: "2026-05-09T00:00:00.000Z",
        },
        workspaceRoot: workspace.workspaceRoot,
      });

      expect(result.status).toBe("conflict");
    } finally {
      workspace.cleanup();
    }
  });

  it("blocks apply when the target file has unsaved editor changes", async () => {
    const workspace = createWorkspace();
    try {
      writeFileSync(path.join(workspace.workspaceRoot, "note.txt"), "old", "utf8");

      await expect(
        applyEditProposal({
          dirtyPaths: ["note.txt"],
          proposal: {
            createdAt: "2026-05-09T00:00:00.000Z",
            diff: "",
            id: "proposal-1",
            newText: "new",
            oldText: "old",
            path: "note.txt",
            status: "pending",
            title: "Edit note.txt",
            updatedAt: "2026-05-09T00:00:00.000Z",
          },
          workspaceRoot: workspace.workspaceRoot,
        }),
      ).rejects.toThrow("unsaved");
    } finally {
      workspace.cleanup();
    }
  });

  it("marks a pending proposal as rejected without writing the file", () => {
    const result = rejectEditProposal({
      createdAt: "2026-05-09T00:00:00.000Z",
      diff: "",
      id: "proposal-1",
      newText: "new",
      oldText: "old",
      path: "note.txt",
      status: "pending",
      title: "Edit note.txt",
      updatedAt: "2026-05-09T00:00:00.000Z",
    });

    expect(result.status).toBe("rejected");
  });
});
