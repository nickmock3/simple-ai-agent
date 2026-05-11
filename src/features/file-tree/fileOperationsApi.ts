import { lstat, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { invalidateWorkspaceStructureContext } from "../ai-agent/workspaceStructureContext";
import { resolveWorkspaceFilePath } from "../workspace/workspaceFilePaths";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";

const createOperationSchema = z.object({
  kind: z.enum(["directory", "file"]),
  operation: z.literal("create"),
  path: z.string().min(1),
  workspaceRoot: z.string().min(1),
});

const deleteOperationSchema = z.object({
  operation: z.literal("delete"),
  path: z.string().min(1),
  workspaceRoot: z.string().min(1),
});

const renameOperationSchema = z.object({
  newPath: z.string().min(1),
  operation: z.literal("rename"),
  path: z.string().min(1),
  workspaceRoot: z.string().min(1),
});

const fileOperationSchema = z.discriminatedUnion("operation", [
  createOperationSchema,
  deleteOperationSchema,
  renameOperationSchema,
]);

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

function requestMessage(error: unknown, fallbackMessage: string): string {
  return error instanceof Error ? error.message : fallbackMessage;
}

async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await lstat(absolutePath);
    return true;
  } catch (error) {
    if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function createWorkspaceItem(
  workspaceRoot: string,
  itemPath: string,
  kind: "directory" | "file",
): Promise<string> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  const resolved = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, itemPath, {
    rejectHiddenSegments: true,
  });

  if (await pathExists(resolved.absolutePath)) {
    throw Object.assign(new Error("Target path already exists"), { status: 409 });
  }

  if (kind === "directory") {
    await mkdir(resolved.absolutePath);
    return resolved.workspaceRelativePath;
  }

  await mkdir(path.dirname(resolved.absolutePath), { recursive: true });
  await writeFile(resolved.absolutePath, "", { flag: "wx" });
  return resolved.workspaceRelativePath;
}

async function deleteWorkspaceItem(
  workspaceRoot: string,
  itemPath: string,
): Promise<string> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  const resolved = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, itemPath, {
    rejectHiddenSegments: true,
    requireExisting: true,
  });

  await rm(resolved.absolutePath, { recursive: true });
  return resolved.workspaceRelativePath;
}

async function renameWorkspaceItem(
  workspaceRoot: string,
  itemPath: string,
  newPath: string,
): Promise<{ path: string; newPath: string }> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  const source = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, itemPath, {
    rejectHiddenSegments: true,
    requireExisting: true,
  });
  const target = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, newPath, {
    rejectHiddenSegments: true,
  });

  if (await pathExists(target.absolutePath)) {
    throw Object.assign(new Error("Target path already exists"), { status: 409 });
  }

  await mkdir(path.dirname(target.absolutePath), { recursive: true });
  await rename(source.absolutePath, target.absolutePath);

  return {
    newPath: target.workspaceRelativePath,
    path: source.workspaceRelativePath,
  };
}

function statusForError(error: unknown): number {
  if (error instanceof Error && "status" in error) {
    const status = Number((error as { status: unknown }).status);
    if (Number.isInteger(status) && status >= 400 && status <= 599) {
      return status;
    }
  }

  return 400;
}

export function createFileOperationsApiHandler() {
  return async function fileOperationsApiHandler(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return jsonResponse({ message: "Method not allowed" }, 405);
    }

    try {
      const parsedBody = fileOperationSchema.safeParse(await request.json());
      if (!parsedBody.success) {
        return jsonResponse({ message: "Invalid file operation request" }, 400);
      }

      if (parsedBody.data.operation === "create") {
        const createdPath = await createWorkspaceItem(
          parsedBody.data.workspaceRoot,
          parsedBody.data.path,
          parsedBody.data.kind,
        );
        invalidateWorkspaceStructureContext(parsedBody.data.workspaceRoot);

        return jsonResponse(
          {
            kind: parsedBody.data.kind,
            operation: "create",
            path: createdPath,
          },
          200,
        );
      }

      if (parsedBody.data.operation === "delete") {
        const deletedPath = await deleteWorkspaceItem(
          parsedBody.data.workspaceRoot,
          parsedBody.data.path,
        );
        invalidateWorkspaceStructureContext(parsedBody.data.workspaceRoot);

        return jsonResponse(
          {
            operation: "delete",
            path: deletedPath,
          },
          200,
        );
      }

      const renamedPath = await renameWorkspaceItem(
        parsedBody.data.workspaceRoot,
        parsedBody.data.path,
        parsedBody.data.newPath,
      );
      invalidateWorkspaceStructureContext(parsedBody.data.workspaceRoot);

      return jsonResponse(
        {
          operation: "rename",
          path: renamedPath.path,
          newPath: renamedPath.newPath,
        },
        200,
      );
    } catch (error) {
      return jsonResponse(
        { message: requestMessage(error, "File operation failed") },
        statusForError(error),
      );
    }
  };
}
