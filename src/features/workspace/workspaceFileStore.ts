import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import {
  noisyDirectoryNames,
  resolveWorkspaceFilePath,
} from "./workspaceFilePaths";
import { resolveWorkspaceRoot } from "./workspacePaths";

export type WorkspaceFileTreeItem = {
  kind: "directory" | "file";
  path: string;
};

export type WorkspaceFileTreeResult = {
  items: WorkspaceFileTreeItem[];
  limit: number;
  truncated: boolean;
};

export type WorkspaceFileContent = {
  content: string;
  path: string;
  truncated: boolean;
};

export type WorkspaceRecentTextFile = {
  mtime: string;
  path: string;
  size: number;
};

export type WorkspaceFileContext = {
  readonly workspaceRoot: string;
};

export type WorkspaceFileStore = {
  createContext(workspaceRoot: string): Promise<WorkspaceFileContext>;
  createDirectory(
    context: WorkspaceFileContext,
    workspaceRelativePath: string,
  ): Promise<string>;
  createFile(
    context: WorkspaceFileContext,
    workspaceRelativePath: string,
    content: string,
  ): Promise<string>;
  delete(
    context: WorkspaceFileContext,
    workspaceRelativePath: string,
  ): Promise<string>;
  exists(
    context: WorkspaceFileContext,
    workspaceRelativePath: string,
  ): Promise<boolean>;
  getFileTree(
    context: WorkspaceFileContext,
    options: {
      filter?: string;
      includeNoisyDirectories?: boolean;
      limit: number;
    },
  ): Promise<WorkspaceFileTreeResult>;
  getRecentTextFiles(
    context: WorkspaceFileContext,
    options: {
      maxFiles: number;
    },
  ): Promise<{
    files: WorkspaceRecentTextFile[];
    omittedFileCount: number;
    truncated: boolean;
  }>;
  readTextFile(
    context: WorkspaceFileContext,
    workspaceRelativePath: string,
    options?: {
      maxBytes?: number;
    },
  ): Promise<WorkspaceFileContent>;
  rename(
    context: WorkspaceFileContext,
    workspaceRelativePath: string,
    newWorkspaceRelativePath: string,
  ): Promise<{
    newPath: string;
    path: string;
  }>;
  saveTextFile(
    context: WorkspaceFileContext,
    workspaceRelativePath: string,
    content: string,
  ): Promise<string>;
};

const DEFAULT_TREE_LIMIT = 100;
const NULL_BYTE_SCAN_SIZE = 8 * 1024;

function normalizeFilter(filter: string): string {
  return filter.trim().toLowerCase();
}

function matchesFilter(relativePath: string, filter: string): boolean {
  if (!filter) {
    return true;
  }

  return relativePath.toLowerCase().includes(filter);
}

function toRelativePath(basePath: string, childName: string): string {
  return basePath ? path.join(basePath, childName) : childName;
}

async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await lstat(absolutePath);
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      (error as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      return false;
    }
    throw error;
  }
}

async function resolveWorkspacePathForWrite(
  workspaceRoot: string,
  workspaceRelativePath: string,
): Promise<{
  absolutePath: string;
  workspaceRelativePath: string;
  workspaceRoot: string;
}> {
  const resolvedPath = await resolveWorkspaceFilePath(
    workspaceRoot,
    workspaceRelativePath,
    {
      rejectHiddenSegments: true,
      requireExisting: false,
    },
  );

  if (!(await pathExists(resolvedPath.absolutePath))) {
    return resolvedPath;
  }

  return resolveWorkspaceFilePath(workspaceRoot, workspaceRelativePath, {
    rejectHiddenSegments: true,
    requireExisting: true,
  });
}

async function resolveExistingWorkspacePath(
  workspaceRoot: string,
  workspaceRelativePath: string,
  options?: {
    rejectHiddenSegments?: boolean;
  },
): Promise<{
  absolutePath: string;
  workspaceRelativePath: string;
  workspaceRoot: string;
}> {
  return resolveWorkspaceFilePath(workspaceRoot, workspaceRelativePath, {
    rejectHiddenSegments: options?.rejectHiddenSegments,
    requireExisting: true,
  });
}

async function walkDirectory(
  absoluteDirectoryPath: string,
  relativeDirectoryPath: string,
  filter: string,
  includeNoisyDirectories: boolean,
  remainingItems: number,
): Promise<WorkspaceFileTreeResult> {
  if (remainingItems <= 0) {
    return { items: [], limit: DEFAULT_TREE_LIMIT, truncated: true };
  }

  const directoryEntries = await readdir(absoluteDirectoryPath, {
    withFileTypes: true,
  });
  directoryEntries.sort((left, right) => left.name.localeCompare(right.name));

  const items: WorkspaceFileTreeItem[] = [];
  let truncated = false;

  for (const entry of directoryEntries) {
    if (items.length >= remainingItems) {
      truncated = true;
      break;
    }

    if (entry.isSymbolicLink()) {
      continue;
    }

    if (
      !includeNoisyDirectories &&
      entry.isDirectory() &&
      noisyDirectoryNames.has(entry.name)
    ) {
      continue;
    }

    const childRelativePath = toRelativePath(relativeDirectoryPath, entry.name);
    const currentMatchesFilter = matchesFilter(childRelativePath, filter);

    if (entry.isDirectory()) {
      const childAbsolutePath = path.join(absoluteDirectoryPath, entry.name);
      const childResult = await walkDirectory(
        childAbsolutePath,
        childRelativePath,
        filter,
        includeNoisyDirectories,
        remainingItems - items.length,
      );
      const shouldIncludeDirectory =
        filter === "" ||
        currentMatchesFilter ||
        childResult.items.length > 0 ||
        childResult.truncated;

      if (!shouldIncludeDirectory) {
        continue;
      }

      const combinedItems: WorkspaceFileTreeItem[] = [
        { kind: "directory", path: childRelativePath },
        ...childResult.items,
      ];
      const availableSlots = remainingItems - items.length;

      if (combinedItems.length > availableSlots) {
        items.push(...combinedItems.slice(0, availableSlots));
        truncated = true;
        break;
      }

      items.push(...combinedItems);
      truncated = truncated || childResult.truncated;
      continue;
    }

    if (entry.isFile() && currentMatchesFilter) {
      items.push({ kind: "file", path: childRelativePath });
    }
  }

  return { items, limit: DEFAULT_TREE_LIMIT, truncated };
}

async function readTextBuffer(
  absolutePath: string,
  maxBytes?: number,
): Promise<{ buffer: Buffer; truncated: boolean }> {
  const fileStat = await stat(absolutePath);
  if (!fileStat.isFile()) {
    throw new Error("File is not readable as text");
  }

  if (maxBytes !== undefined && fileStat.size > maxBytes) {
    throw new Error(`File is too large to open (max ${maxBytes} bytes)`);
  }

  const buffer = await readFile(absolutePath);
  if (buffer.includes(0x00)) {
    throw new Error("File appears to be binary");
  }

  return { buffer, truncated: false };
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
      const { bytesRead } = await handle.read(
        buffer,
        0,
        buffer.length,
        position,
      );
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

type RecentTextCandidate = {
  mtimeMs: number;
  path: string;
  size: number;
};

async function walkRecentTextFiles(
  absoluteDirectoryPath: string,
  relativeDirectoryPath: string,
  candidates: RecentTextCandidate[],
): Promise<void> {
  const directoryEntries = await readdir(absoluteDirectoryPath, {
    withFileTypes: true,
  });
  directoryEntries.sort((left, right) => left.name.localeCompare(right.name));

  for (const entry of directoryEntries) {
    if (entry.isSymbolicLink()) {
      continue;
    }

    if (entry.isDirectory()) {
      if (noisyDirectoryNames.has(entry.name)) {
        continue;
      }

      const childRelativePath = toRelativePath(
        relativeDirectoryPath,
        entry.name,
      );
      await walkRecentTextFiles(
        path.join(absoluteDirectoryPath, entry.name),
        childRelativePath,
        candidates,
      );
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const childRelativePath = toRelativePath(relativeDirectoryPath, entry.name);
    const absolutePath = path.join(absoluteDirectoryPath, entry.name);
    try {
      const fileStat = await stat(absolutePath);
      if (!fileStat.isFile() || !(await fileLooksTextLike(absolutePath))) {
        continue;
      }

      candidates.push({
        mtimeMs: fileStat.mtimeMs,
        path: toWorkspacePath(childRelativePath),
        size: fileStat.size,
      });
    } catch {
      continue;
    }
  }
}

async function createLocalWorkspaceFileContext(
  workspaceRoot: string,
): Promise<WorkspaceFileContext> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  return { workspaceRoot: resolvedWorkspaceRoot };
}

async function createWorkspaceDirectory(
  context: WorkspaceFileContext,
  workspaceRelativePath: string,
): Promise<string> {
  const resolvedPath = await resolveWorkspacePathForWrite(
    context.workspaceRoot,
    workspaceRelativePath,
  );
  if (await pathExists(resolvedPath.absolutePath)) {
    throw Object.assign(new Error("Target path already exists"), {
      status: 409,
    });
  }

  await mkdir(resolvedPath.absolutePath);
  return resolvedPath.workspaceRelativePath;
}

async function createWorkspaceFile(
  context: WorkspaceFileContext,
  workspaceRelativePath: string,
  content: string,
): Promise<string> {
  const resolvedPath = await resolveWorkspacePathForWrite(
    context.workspaceRoot,
    workspaceRelativePath,
  );
  if (await pathExists(resolvedPath.absolutePath)) {
    throw Object.assign(new Error("Target path already exists"), {
      status: 409,
    });
  }

  await mkdir(path.dirname(resolvedPath.absolutePath), { recursive: true });
  await writeFile(resolvedPath.absolutePath, content, {
    flag: "wx",
    encoding: "utf8",
  });
  return resolvedPath.workspaceRelativePath;
}

async function deleteWorkspacePath(
  context: WorkspaceFileContext,
  workspaceRelativePath: string,
): Promise<string> {
  const resolvedPath = await resolveExistingWorkspacePath(
    context.workspaceRoot,
    workspaceRelativePath,
    {
      rejectHiddenSegments: true,
    },
  );
  await rm(resolvedPath.absolutePath, { recursive: true });
  return resolvedPath.workspaceRelativePath;
}

async function workspacePathExists(
  context: WorkspaceFileContext,
  workspaceRelativePath: string,
): Promise<boolean> {
  const resolvedPath = await resolveWorkspaceFilePath(
    context.workspaceRoot,
    workspaceRelativePath,
    {
      requireExisting: false,
    },
  );
  return pathExists(resolvedPath.absolutePath);
}

async function getWorkspaceFileTree(
  context: WorkspaceFileContext,
  options: {
    filter?: string;
    includeNoisyDirectories?: boolean;
    limit: number;
  },
): Promise<WorkspaceFileTreeResult> {
  const filter = normalizeFilter(options.filter ?? "");
  const limit =
    Number.isSafeInteger(options.limit) && options.limit > 0
      ? options.limit
      : DEFAULT_TREE_LIMIT;
  const walkResult = await walkDirectory(
    context.workspaceRoot,
    "",
    filter,
    options.includeNoisyDirectories ?? false,
    limit,
  );

  return {
    items: walkResult.items,
    limit,
    truncated: walkResult.truncated,
  };
}

async function getWorkspaceRecentTextFiles(
  context: WorkspaceFileContext,
  options: {
    maxFiles: number;
  },
): Promise<{
  files: WorkspaceRecentTextFile[];
  omittedFileCount: number;
  truncated: boolean;
}> {
  const maxFiles =
    Number.isSafeInteger(options.maxFiles) && options.maxFiles > 0
      ? options.maxFiles
      : 10;
  const candidates: RecentTextCandidate[] = [];

  await walkRecentTextFiles(context.workspaceRoot, "", candidates);

  candidates.sort((left, right) => {
    if (left.mtimeMs !== right.mtimeMs) {
      return right.mtimeMs - left.mtimeMs;
    }

    return left.path.localeCompare(right.path);
  });

  const files = candidates.slice(0, maxFiles).map((candidate) => ({
    mtime: new Date(candidate.mtimeMs).toISOString(),
    path: candidate.path,
    size: candidate.size,
  }));

  return {
    files,
    omittedFileCount: Math.max(0, candidates.length - files.length),
    truncated: candidates.length > files.length,
  };
}

async function readWorkspaceTextFile(
  context: WorkspaceFileContext,
  workspaceRelativePath: string,
  options?: {
    maxBytes?: number;
  },
): Promise<WorkspaceFileContent> {
  const resolvedPath = await resolveExistingWorkspacePath(
    context.workspaceRoot,
    workspaceRelativePath,
  );
  const fileBuffer = await readTextBuffer(
    resolvedPath.absolutePath,
    options?.maxBytes,
  );

  return {
    content: fileBuffer.buffer.toString("utf8"),
    path: resolvedPath.workspaceRelativePath,
    truncated: fileBuffer.truncated,
  };
}

async function renameWorkspacePath(
  context: WorkspaceFileContext,
  workspaceRelativePath: string,
  newWorkspaceRelativePath: string,
): Promise<{ newPath: string; path: string }> {
  const source = await resolveExistingWorkspacePath(
    context.workspaceRoot,
    workspaceRelativePath,
    {
      rejectHiddenSegments: true,
    },
  );
  const target = await resolveWorkspacePathForWrite(
    context.workspaceRoot,
    newWorkspaceRelativePath,
  );

  if (await pathExists(target.absolutePath)) {
    throw Object.assign(new Error("Target path already exists"), {
      status: 409,
    });
  }

  await mkdir(path.dirname(target.absolutePath), { recursive: true });
  await rename(source.absolutePath, target.absolutePath);

  return {
    newPath: target.workspaceRelativePath,
    path: source.workspaceRelativePath,
  };
}

async function saveWorkspaceTextFile(
  context: WorkspaceFileContext,
  workspaceRelativePath: string,
  content: string,
): Promise<string> {
  const resolvedPath = await resolveWorkspacePathForWrite(
    context.workspaceRoot,
    workspaceRelativePath,
  );
  await mkdir(path.dirname(resolvedPath.absolutePath), { recursive: true });
  await writeFile(resolvedPath.absolutePath, content, "utf8");
  return resolvedPath.workspaceRelativePath;
}

export const localWorkspaceFileStore: WorkspaceFileStore = {
  createContext: createLocalWorkspaceFileContext,
  createDirectory: createWorkspaceDirectory,
  createFile: createWorkspaceFile,
  delete: deleteWorkspacePath,
  exists: workspacePathExists,
  getFileTree: getWorkspaceFileTree,
  getRecentTextFiles: getWorkspaceRecentTextFiles,
  readTextFile: readWorkspaceTextFile,
  rename: renameWorkspacePath,
  saveTextFile: saveWorkspaceTextFile,
};
