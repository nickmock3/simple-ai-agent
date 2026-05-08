import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { resolveWorkspaceFilePath } from "../workspace/workspaceFilePaths";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";

const MAX_READ_BYTES = 1024 * 1024;

const readQuerySchema = z.object({
  path: z.string().min(1),
  workspaceRoot: z.string().min(1),
});

const writeBodySchema = z.object({
  content: z.string(),
  path: z.string().min(1),
  workspaceRoot: z.string().min(1),
});

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

function requestMessage(error: unknown, fallbackMessage: string): string {
  return error instanceof Error ? error.message : fallbackMessage;
}

async function resolveReadPath(
  workspaceRoot: string,
  filePath: string,
): Promise<{ absolutePath: string; workspaceRoot: string }> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  const resolved = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, filePath, {
    requireExisting: true,
  });

  return {
    absolutePath: resolved.absolutePath,
    workspaceRoot: resolved.workspaceRoot,
  };
}

async function readTextFile(filePath: string): Promise<{ content: string; truncated: boolean }> {
  const fileStat = await stat(filePath);
  if (!fileStat.isFile()) {
    throw new Error("File is not readable as text");
  }

  if (fileStat.size > MAX_READ_BYTES) {
    throw new Error(`File is too large to open (max ${MAX_READ_BYTES} bytes)`);
  }

  const fileBuffer = await readFile(filePath);
  if (fileBuffer.includes(0x00)) {
    throw new Error("File appears to be binary");
  }

  return {
    content: fileBuffer.toString("utf8"),
    truncated: false,
  };
}

async function saveTextFile(workspaceRoot: string, filePath: string, content: string): Promise<string> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  const resolved = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, filePath, {
    rejectHiddenSegments: true,
  });

  await mkdir(path.dirname(resolved.absolutePath), { recursive: true });
  await writeFile(resolved.absolutePath, content, "utf8");

  return resolved.workspaceRelativePath;
}

export function createFileContentApiHandler() {
  return async function fileContentApiHandler(request: Request): Promise<Response> {
    if (request.method === "GET") {
      const parsedQuery = readQuerySchema.safeParse({
        path: new URL(request.url).searchParams.get("path") ?? "",
        workspaceRoot: new URL(request.url).searchParams.get("workspaceRoot") ?? "",
      });

      if (!parsedQuery.success) {
        return jsonResponse({ message: "Invalid file read request" }, 400);
      }

      try {
        const filePath = await resolveReadPath(
          parsedQuery.data.workspaceRoot,
          parsedQuery.data.path,
        );
        const fileContent = await readTextFile(filePath.absolutePath);
        const relativePath = path.relative(filePath.workspaceRoot, filePath.absolutePath);

        return jsonResponse(
          {
            content: fileContent.content,
            path: relativePath,
            truncated: fileContent.truncated,
          },
          200,
        );
      } catch (error) {
        return jsonResponse(
          { message: requestMessage(error, "File read failed") },
          error instanceof Error && error.message.startsWith("File is too large") ? 413 : 400,
        );
      }
    }

    if (request.method === "PUT") {
      try {
        const parsedBody = writeBodySchema.safeParse(await request.json());
        if (!parsedBody.success) {
          return jsonResponse({ message: "Invalid file write request" }, 400);
        }

        const savedPath = await saveTextFile(
          parsedBody.data.workspaceRoot,
          parsedBody.data.path,
          parsedBody.data.content,
        );

        return jsonResponse(
          {
            content: parsedBody.data.content,
            path: savedPath,
          },
          200,
        );
      } catch (error) {
        return jsonResponse({ message: requestMessage(error, "File write failed") }, 400);
      }
    }

    return jsonResponse({ message: "Method not allowed" }, 405);
  };
}
