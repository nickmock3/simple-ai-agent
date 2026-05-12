import { readdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { noisyDirectoryNames } from "../workspace/workspaceFilePaths";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";

const fileTreeQuerySchema = z.object({
  filter: z.string().trim().optional().default(""),
  includeNoisyDirectories: z.boolean().optional().default(false),
  workspaceRoot: z.string().min(1),
});

export type FileTreeItem = {
  kind: "directory" | "file";
  path: string;
};

type DirectoryWalkResult = {
  items: FileTreeItem[];
  truncated: boolean;
};

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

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

async function walkDirectory(
  absoluteDirectoryPath: string,
  relativeDirectoryPath: string,
  filter: string,
  includeNoisyDirectories: boolean,
  remainingItems: number,
): Promise<DirectoryWalkResult> {
  if (remainingItems <= 0) {
    return { items: [], truncated: true };
  }

  const directoryEntries = await readdir(absoluteDirectoryPath, { withFileTypes: true });
  directoryEntries.sort((left, right) => left.name.localeCompare(right.name));

  const items: FileTreeItem[] = [];
  let truncated = false;

  for (const entry of directoryEntries) {
    if (items.length >= remainingItems) {
      truncated = true;
      break;
    }

    if (entry.isSymbolicLink()) {
      continue;
    }

    if (!includeNoisyDirectories && entry.isDirectory() && noisyDirectoryNames.has(entry.name)) {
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

      const combinedItems: FileTreeItem[] = [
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

  return { items, truncated };
}

export function createFileTreeApiHandler() {
  return async function fileTreeApiHandler(request: Request): Promise<Response> {
    if (request.method !== "GET") {
      return jsonResponse({ message: "Method not allowed" }, 405);
    }

    const parsedQuery = fileTreeQuerySchema.safeParse({
      filter: new URL(request.url).searchParams.get("filter") ?? "",
      includeNoisyDirectories: new URL(request.url).searchParams.get("includeNoisyDirectories") === "true",
      workspaceRoot: new URL(request.url).searchParams.get("workspaceRoot") ?? "",
    });

    if (!parsedQuery.success) {
      return jsonResponse({ message: "Invalid file tree request" }, 400);
    }

    try {
      const workspaceRoot = await resolveWorkspaceRoot(parsedQuery.data.workspaceRoot);

      const filter = normalizeFilter(parsedQuery.data.filter);
      const walkResult = await walkDirectory(
        workspaceRoot,
        "",
        filter,
        parsedQuery.data.includeNoisyDirectories,
        100,
      );

      return jsonResponse(
        {
          items: walkResult.items,
          limit: 100,
          truncated: walkResult.truncated,
        },
        200,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "File tree request failed";
      return jsonResponse({ message }, 400);
    }
  };
}
