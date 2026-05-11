import { open, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { noisyDirectoryNames } from "../workspace/workspaceFilePaths";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";

const DEFAULT_MAX_FILES = 10;
const NULL_BYTE_SCAN_SIZE = 8 * 1024;

export type RecentTextFile = {
  mtime: string;
  path: string;
  size: number;
};

export type RecentTextFilesContext = {
  files: RecentTextFile[];
  generatedAt: string;
  maxFiles: number;
  omittedFileCount: number;
  truncated: boolean;
};

export type LoadRecentTextFilesContextOptions = {
  maxFiles?: number;
  workspaceRoot: string;
};

type WalkCandidate = {
  mtimeMs: number;
  path: string;
  size: number;
};

function normalizeMaxFiles(maxFiles: number | undefined): number {
  if (maxFiles === undefined) {
    return DEFAULT_MAX_FILES;
  }

  if (!Number.isSafeInteger(maxFiles) || maxFiles <= 0) {
    return DEFAULT_MAX_FILES;
  }

  return maxFiles;
}

function toWorkspacePath(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

async function fileLooksTextLike(absolutePath: string): Promise<boolean> {
  const handle = await open(absolutePath, "r");
  const buffer = Buffer.alloc(NULL_BYTE_SCAN_SIZE);

  try {
    let position = 0;
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
      if (bytesRead === 0) {
        return true;
      }

      if (buffer.subarray(0, bytesRead).includes(0x00)) {
        return false;
      }

      position += bytesRead;
    }
  } finally {
    await handle.close();
  }
}

async function walkWorkspace(
  absoluteDirectoryPath: string,
  relativeDirectoryPath: string,
  candidates: WalkCandidate[],
): Promise<void> {
  const directoryEntries = await readdir(absoluteDirectoryPath, { withFileTypes: true });
  directoryEntries.sort((left, right) => left.name.localeCompare(right.name));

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
      await walkWorkspace(path.join(absoluteDirectoryPath, entry.name), childRelativePath, candidates);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const childRelativePath = relativeDirectoryPath
      ? path.join(relativeDirectoryPath, entry.name)
      : entry.name;
    const absolutePath = path.join(absoluteDirectoryPath, entry.name);
    let fileStat: Awaited<ReturnType<typeof stat>>;
    let looksTextLike = false;
    try {
      fileStat = await stat(absolutePath);
      looksTextLike = fileStat.isFile() && (await fileLooksTextLike(absolutePath));
    } catch {
      continue;
    }

    if (!looksTextLike) {
      continue;
    }

    candidates.push({
      mtimeMs: fileStat.mtimeMs,
      path: toWorkspacePath(childRelativePath),
      size: fileStat.size,
    });
  }
}

export async function loadRecentTextFilesContext(
  options: LoadRecentTextFilesContextOptions,
): Promise<RecentTextFilesContext> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(options.workspaceRoot);
  const maxFiles = normalizeMaxFiles(options.maxFiles);
  const candidates: WalkCandidate[] = [];

  await walkWorkspace(resolvedWorkspaceRoot, "", candidates);

  candidates.sort((left, right) => {
    if (left.mtimeMs !== right.mtimeMs) {
      return right.mtimeMs - left.mtimeMs;
    }

    return left.path.localeCompare(right.path);
  });

  const displayedFiles = candidates.slice(0, maxFiles).map((candidate) => ({
    mtime: new Date(candidate.mtimeMs).toISOString(),
    path: candidate.path,
    size: candidate.size,
  }));

  return {
    files: displayedFiles,
    generatedAt: new Date().toISOString(),
    maxFiles,
    omittedFileCount: Math.max(0, candidates.length - displayedFiles.length),
    truncated: candidates.length > displayedFiles.length,
  };
}
