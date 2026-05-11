import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { invalidateWorkspaceStructureContext } from "../ai-agent/workspaceStructureContext";
import { resolveWorkspaceFilePath } from "../workspace/workspaceFilePaths";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";
import type { EditProposal } from "./conversationSchemas";

export type CreateEditProposalInput = {
  newText: string;
  oldText: string;
  path: string;
  workspaceRoot: string;
};

export type CreateFileProposalInput = {
  content: string;
  path: string;
  workspaceRoot: string;
};

export type CreateDirectoryProposalInput = {
  path: string;
  workspaceRoot: string;
};

export type ApplyEditProposalInput = {
  dirtyPaths: string[];
  proposal: EditProposal;
  workspaceRoot: string;
};

function nowIso() {
  return new Date().toISOString();
}

function createProposalId(input: CreateEditProposalInput): string {
  return createHash("sha256")
    .update(`${input.workspaceRoot}\0${input.path}\0${input.oldText}\0${input.newText}\0${randomUUID()}`)
    .digest("hex")
    .slice(0, 24);
}

function createDiff(path: string, oldText: string, newText: string): string {
  return [`--- ${path}`, `+++ ${path}`, "@@", `-${oldText}`, `+${newText}`].join("\n");
}

function createNewFileDiff(path: string, content: string): string {
  return [`--- /dev/null`, `+++ ${path}`, "@@", ...content.split("\n").map((line) => `+${line}`)].join("\n");
}

function createNewDirectoryDiff(path: string): string {
  const displayPath = path.endsWith("/") ? path : `${path}/`;
  return [`--- /dev/null`, `+++ ${displayPath}`, "@@", `+directory: ${path}`].join("\n");
}

function countExactOccurrences(text: string, needle: string): number {
  let count = 0;
  let offset = 0;

  while (offset >= 0) {
    const foundIndex = text.indexOf(needle, offset);
    if (foundIndex === -1) {
      break;
    }

    count += 1;
    offset = foundIndex + 1;
  }

  return count;
}

function replaceExactOnce(text: string, oldText: string, newText: string): string {
  const matchCount = countExactOccurrences(text, oldText);
  if (matchCount !== 1) {
    throw new Error("Edit proposals require oldText to match exactly once");
  }

  const matchIndex = text.indexOf(oldText);
  if (matchIndex === -1) {
    throw new Error("Edit proposals require oldText to match exactly once");
  }

  return `${text.slice(0, matchIndex)}${newText}${text.slice(matchIndex + oldText.length)}`;
}

function normalizePathForComparison(relativePath: string): string {
  return path.normalize(relativePath);
}

function isDirtyPath(proposalPath: string, dirtyPaths: string[]): boolean {
  const normalizedProposalPath = normalizePathForComparison(proposalPath);
  return dirtyPaths.some((dirtyPath) => {
    try {
      return normalizePathForComparison(dirtyPath) === normalizedProposalPath;
    } catch {
      return dirtyPath === proposalPath;
    }
  });
}

async function readWorkspaceTextFile(absolutePath: string): Promise<string> {
  const fileBuffer = await readFile(absolutePath);
  if (fileBuffer.includes(0x00)) {
    throw new Error("File appears to be binary");
  }

  return fileBuffer.toString("utf8");
}

async function resolveProposalPath(workspaceRoot: string, filePath: string) {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  const resolvedPath = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, filePath, {
    rejectHiddenSegments: true,
    requireExisting: true,
  });

  return {
    absolutePath: resolvedPath.absolutePath,
    workspaceRelativePath: resolvedPath.workspaceRelativePath,
    workspaceRoot: resolvedWorkspaceRoot,
  };
}

async function resolveNewProposalPath(workspaceRoot: string, filePath: string) {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  const resolvedPath = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, filePath, {
    rejectHiddenSegments: true,
    requireExisting: false,
  });

  return {
    absolutePath: resolvedPath.absolutePath,
    workspaceRelativePath: resolvedPath.workspaceRelativePath,
    workspaceRoot: resolvedWorkspaceRoot,
  };
}

async function fileExists(absolutePath: string): Promise<boolean> {
  return stat(absolutePath)
    .then((stats) => stats.isFile())
    .catch((error: unknown) => {
      if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    });
}

async function pathExists(absolutePath: string): Promise<boolean> {
  return stat(absolutePath)
    .then(() => true)
    .catch((error: unknown) => {
      if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    });
}

async function directoryExists(absolutePath: string): Promise<boolean> {
  return stat(absolutePath)
    .then((stats) => stats.isDirectory())
    .catch((error: unknown) => {
      if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    });
}

export async function createEditProposalForWorkspace(
  input: CreateEditProposalInput,
): Promise<EditProposal> {
  const resolvedInput = await resolveProposalPath(input.workspaceRoot, input.path);
  const currentContent = await readWorkspaceTextFile(resolvedInput.absolutePath);
  const createdAt = nowIso();

  if (countExactOccurrences(currentContent, input.oldText) !== 1) {
    throw new Error("Edit proposals require oldText to match exactly once");
  }

  return {
    createdAt,
    diff: createDiff(resolvedInput.workspaceRelativePath, input.oldText, input.newText),
    id: createProposalId({
      ...input,
      workspaceRoot: resolvedInput.workspaceRoot,
      path: resolvedInput.workspaceRelativePath,
    }),
    newText: input.newText,
    oldText: input.oldText,
    operation: "edit",
    path: resolvedInput.workspaceRelativePath,
    status: "pending",
    title: `Edit ${resolvedInput.workspaceRelativePath}`,
    updatedAt: createdAt,
  };
}

export async function createFileProposalForWorkspace(
  input: CreateFileProposalInput,
): Promise<EditProposal> {
  const resolvedInput = await resolveNewProposalPath(input.workspaceRoot, input.path);
  if (await fileExists(resolvedInput.absolutePath)) {
    throw new Error("Create proposal target file already exists");
  }

  const createdAt = nowIso();
  return {
    createdAt,
    diff: createNewFileDiff(resolvedInput.workspaceRelativePath, input.content),
    id: createProposalId({
      newText: input.content,
      oldText: "",
      path: resolvedInput.workspaceRelativePath,
      workspaceRoot: resolvedInput.workspaceRoot,
    }),
    newText: input.content,
    oldText: "",
    operation: "create",
    path: resolvedInput.workspaceRelativePath,
    status: "pending",
    title: `Create ${resolvedInput.workspaceRelativePath}`,
    updatedAt: createdAt,
  };
}

export async function createDirectoryProposalForWorkspace(
  input: CreateDirectoryProposalInput,
): Promise<EditProposal> {
  const resolvedInput = await resolveNewProposalPath(input.workspaceRoot, input.path);
  if (await pathExists(resolvedInput.absolutePath)) {
    throw new Error("Create directory proposal target path already exists");
  }
  if (!(await directoryExists(path.dirname(resolvedInput.absolutePath)))) {
    throw new Error("Parent directory does not exist");
  }

  const createdAt = nowIso();
  return {
    createdAt,
    diff: createNewDirectoryDiff(resolvedInput.workspaceRelativePath),
    id: createProposalId({
      newText: "",
      oldText: "",
      path: resolvedInput.workspaceRelativePath,
      workspaceRoot: resolvedInput.workspaceRoot,
    }),
    newText: "",
    oldText: "",
    operation: "createDirectory",
    path: resolvedInput.workspaceRelativePath,
    status: "pending",
    title: `Create directory ${resolvedInput.workspaceRelativePath}`,
    updatedAt: createdAt,
  };
}

export async function applyEditProposal(
  input: ApplyEditProposalInput,
): Promise<EditProposal> {
  const resolvedInput =
    input.proposal.operation === "create" || input.proposal.operation === "createDirectory"
      ? await resolveNewProposalPath(input.workspaceRoot, input.proposal.path)
      : await resolveProposalPath(input.workspaceRoot, input.proposal.path);

  if (isDirtyPath(resolvedInput.workspaceRelativePath, input.dirtyPaths)) {
    throw new Error("Cannot apply edit proposal while the target file has unsaved editor changes");
  }

  if (input.proposal.operation === "create") {
    const updatedAt = nowIso();
    if (await fileExists(resolvedInput.absolutePath)) {
      return {
        ...input.proposal,
        status: "conflict",
        updatedAt,
      };
    }

    await mkdir(path.dirname(resolvedInput.absolutePath), { recursive: true });
    await writeFile(resolvedInput.absolutePath, input.proposal.newText, "utf8");
    invalidateWorkspaceStructureContext(input.workspaceRoot);
    return {
      ...input.proposal,
      status: "applied",
      updatedAt,
    };
  }

  if (input.proposal.operation === "createDirectory") {
    const updatedAt = nowIso();
    if (await pathExists(resolvedInput.absolutePath)) {
      return {
        ...input.proposal,
        status: "conflict",
        updatedAt,
      };
    }
    if (!(await directoryExists(path.dirname(resolvedInput.absolutePath)))) {
      return {
        ...input.proposal,
        status: "conflict",
        updatedAt,
      };
    }

    await mkdir(resolvedInput.absolutePath);
    invalidateWorkspaceStructureContext(input.workspaceRoot);
    return {
      ...input.proposal,
      status: "applied",
      updatedAt,
    };
  }

  const currentContent = await readWorkspaceTextFile(resolvedInput.absolutePath);
  const matchCount = countExactOccurrences(currentContent, input.proposal.oldText);

  if (matchCount !== 1) {
    const updatedAt = nowIso();
    return {
      ...input.proposal,
      status: "conflict",
      updatedAt,
    };
  }

  const updatedContent = replaceExactOnce(
    currentContent,
    input.proposal.oldText,
    input.proposal.newText,
  );

  await mkdir(path.dirname(resolvedInput.absolutePath), { recursive: true });
  await writeFile(resolvedInput.absolutePath, updatedContent, "utf8");
  const updatedAt = nowIso();

  return {
    ...input.proposal,
    status: "applied",
    updatedAt,
  };
}

export function rejectEditProposal(proposal: EditProposal): EditProposal {
  const updatedAt = nowIso();
  return {
    ...proposal,
    status: "rejected",
    updatedAt,
  };
}
