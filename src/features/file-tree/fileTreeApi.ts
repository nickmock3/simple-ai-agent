import { z } from "zod";
import {
  LocalWorkspaceFileStore,
  type WorkspaceFileStore,
  type WorkspaceFileTreeItem,
} from "../workspace/workspaceFileStore";

const fileTreeQuerySchema = z.object({
  filter: z.string().trim().optional().default(""),
  includeNoisyDirectories: z.boolean().optional().default(false),
  workspaceRoot: z.string().min(1),
});

export type FileTreeItem = WorkspaceFileTreeItem;

export type FileTreeApiOptions = {
  openFileStore?: (workspaceRoot: string) => Promise<WorkspaceFileStore>;
};

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

export function createFileTreeApiHandler(options: FileTreeApiOptions = {}) {
  const openFileStore = options.openFileStore ?? LocalWorkspaceFileStore.open;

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
      const store = await openFileStore(parsedQuery.data.workspaceRoot);
      const tree = await store.getFileTree({
        filter: parsedQuery.data.filter,
        includeNoisyDirectories: parsedQuery.data.includeNoisyDirectories,
        limit: 100,
      });

      return jsonResponse(tree, 200);
    } catch (error) {
      const message = error instanceof Error ? error.message : "File tree request failed";
      return jsonResponse({ message }, 400);
    }
  };
}

