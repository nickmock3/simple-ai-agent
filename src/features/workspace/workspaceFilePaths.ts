import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { resolveWorkspaceRoot } from "./workspacePaths";

export const noisyDirectoryNames = new Set([".git", "node_modules", "dist", ".data"]);

export function normalizeWorkspaceRelativePath(workspaceRelativePath: string): string {
  if (!workspaceRelativePath.trim()) {
    throw new Error("Path must not be empty");
  }

  if (path.isAbsolute(workspaceRelativePath)) {
    throw new Error("Path must be workspace-relative");
  }

  const normalizedPath = path.normalize(workspaceRelativePath);
  if (normalizedPath === "." || normalizedPath === "") {
    throw new Error("Path must not be empty");
  }

  if (
    normalizedPath === ".." ||
    normalizedPath.startsWith(`..${path.sep}`) ||
    normalizedPath.includes(`${path.sep}..${path.sep}`) ||
    normalizedPath.endsWith(`${path.sep}..`)
  ) {
    throw new Error("Path must stay within the workspace");
  }

  return normalizedPath;
}

export function hasHiddenPathSegment(workspaceRelativePath: string): boolean {
  return workspaceRelativePath.split(/[\\/]+/).some((segment) => {
    if (!segment || segment === "." || segment === "..") {
      return false;
    }

    return segment.startsWith(".");
  });
}

function isWithinWorkspace(workspaceRoot: string, candidatePath: string): boolean {
  const relativePath = path.relative(workspaceRoot, candidatePath);
  return relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath));
}

async function resolveExistingAncestor(candidatePath: string): Promise<string> {
  let currentPath = candidatePath;

  while (true) {
    try {
      await stat(currentPath);
      return currentPath;
    } catch (error) {
      if (!(error instanceof Error) || (error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }

      const parentPath = path.dirname(currentPath);
      if (parentPath === currentPath) {
        throw new Error("Workspace path does not exist");
      }

      currentPath = parentPath;
    }
  }
}

export async function resolveWorkspaceFilePath(
  workspaceRoot: string,
  workspaceRelativePath: string,
  options?: {
    rejectHiddenSegments?: boolean;
    requireExisting?: boolean;
  },
): Promise<{ absolutePath: string; workspaceRoot: string; workspaceRelativePath: string }> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  const normalizedRelativePath = normalizeWorkspaceRelativePath(workspaceRelativePath);

  if (options?.rejectHiddenSegments && hasHiddenPathSegment(normalizedRelativePath)) {
    throw new Error("Hidden path segments are not allowed");
  }

  const absolutePath = path.resolve(resolvedWorkspaceRoot, normalizedRelativePath);
  if (!isWithinWorkspace(resolvedWorkspaceRoot, absolutePath)) {
    throw new Error("Path must stay within the workspace");
  }

  if (options?.requireExisting) {
    const realAbsolutePath = await realpath(absolutePath);
    if (!isWithinWorkspace(resolvedWorkspaceRoot, realAbsolutePath)) {
      throw new Error("Path escapes the workspace");
    }
    return {
      absolutePath: realAbsolutePath,
      workspaceRelativePath: normalizedRelativePath,
      workspaceRoot: resolvedWorkspaceRoot,
    };
  }

  const existingAncestor = await resolveExistingAncestor(path.dirname(absolutePath));
  const realAncestor = await realpath(existingAncestor);
  if (!isWithinWorkspace(resolvedWorkspaceRoot, realAncestor)) {
    throw new Error("Path escapes the workspace");
  }

  return {
    absolutePath,
    workspaceRelativePath: normalizedRelativePath,
    workspaceRoot: resolvedWorkspaceRoot,
  };
}
