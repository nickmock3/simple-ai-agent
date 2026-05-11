import { readdir } from "node:fs/promises";
import path from "node:path";
import { noisyDirectoryNames } from "../workspace/workspaceFilePaths";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";

const DEFAULT_MAX_ENTRIES = 200;

export type WorkspaceStructureContext = {
  directoryCount: number;
  fileCount: number;
  generatedAt: string;
  omittedEntryCount: number;
  summary: string;
  truncated: boolean;
  workspaceRoot: string;
};

export type LoadWorkspaceStructureContextOptions = {
  maxEntries?: number;
  workspaceRoot: string;
};

type WalkEntry = {
  kind: "directory" | "file";
  path: string;
};

const workspaceStructureContextCache = new Map<string, WorkspaceStructureContext>();

function normalizeMaxEntries(maxEntries: number | undefined): number {
  if (maxEntries === undefined) {
    return DEFAULT_MAX_ENTRIES;
  }

  if (!Number.isSafeInteger(maxEntries) || maxEntries <= 0) {
    return DEFAULT_MAX_ENTRIES;
  }

  return maxEntries;
}

function toWorkspaceSummaryPath(relativePath: string, kind: WalkEntry["kind"]): string {
  const normalizedPath = relativePath.split(path.sep).join("/");
  return kind === "directory" ? `${normalizedPath}/` : normalizedPath;
}

async function walkWorkspaceStructure(
  absoluteDirectoryPath: string,
  relativeDirectoryPath: string,
  entries: WalkEntry[],
): Promise<{ directoryCount: number; fileCount: number }> {
  const directoryEntries = await readdir(absoluteDirectoryPath, { withFileTypes: true });
  directoryEntries.sort((left, right) => {
    if (left.isDirectory() !== right.isDirectory()) {
      return left.isDirectory() ? -1 : 1;
    }
    return left.name.localeCompare(right.name);
  });

  let directoryCount = 0;
  let fileCount = 0;

  for (const entry of directoryEntries) {
    if (entry.isSymbolicLink()) {
      continue;
    }

    if (entry.isDirectory()) {
      if (noisyDirectoryNames.has(entry.name)) {
        continue;
      }

      const childRelativePath = relativeDirectoryPath
        ? path.join(relativeDirectoryPath, entry.name)
        : entry.name;
      entries.push({ kind: "directory", path: childRelativePath });
      directoryCount += 1;

      const childCounts = await walkWorkspaceStructure(
        path.join(absoluteDirectoryPath, entry.name),
        childRelativePath,
        entries,
      );
      directoryCount += childCounts.directoryCount;
      fileCount += childCounts.fileCount;
      continue;
    }

    if (entry.isFile()) {
      const childRelativePath = relativeDirectoryPath
        ? path.join(relativeDirectoryPath, entry.name)
        : entry.name;
      entries.push({ kind: "file", path: childRelativePath });
      fileCount += 1;
    }
  }

  return { directoryCount, fileCount };
}

function formatSummary(entries: WalkEntry[], maxEntries: number): {
  omittedEntryCount: number;
  summary: string;
  truncated: boolean;
} {
  const displayedEntries = entries.slice(0, maxEntries);
  const omittedEntryCount = Math.max(0, entries.length - displayedEntries.length);
  const lines = [
    "./",
    ...displayedEntries.map((entry) => toWorkspaceSummaryPath(entry.path, entry.kind)),
  ];

  if (omittedEntryCount > 0) {
    lines.push(`Summary truncated: ${omittedEntryCount} entries omitted.`);
  }

  return {
    omittedEntryCount,
    summary: lines.join("\n"),
    truncated: omittedEntryCount > 0,
  };
}

export async function loadWorkspaceStructureContext(
  options: LoadWorkspaceStructureContextOptions,
): Promise<WorkspaceStructureContext> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(options.workspaceRoot);
  const entries: WalkEntry[] = [];
  const counts = await walkWorkspaceStructure(resolvedWorkspaceRoot, "", entries);
  const summary = formatSummary(entries, normalizeMaxEntries(options.maxEntries));

  return {
    directoryCount: counts.directoryCount,
    fileCount: counts.fileCount,
    generatedAt: new Date().toISOString(),
    omittedEntryCount: summary.omittedEntryCount,
    summary: summary.summary,
    truncated: summary.truncated,
    workspaceRoot: options.workspaceRoot,
  };
}

export async function getWorkspaceStructureContext(
  options: LoadWorkspaceStructureContextOptions,
): Promise<WorkspaceStructureContext> {
  const cacheKey = options.workspaceRoot;
  const cachedContext = workspaceStructureContextCache.get(cacheKey);
  if (cachedContext) {
    return cachedContext;
  }

  const context = await loadWorkspaceStructureContext(options);
  workspaceStructureContextCache.set(cacheKey, context);
  return context;
}

export function invalidateWorkspaceStructureContext(workspaceRoot: string): void {
  workspaceStructureContextCache.delete(workspaceRoot);
}
