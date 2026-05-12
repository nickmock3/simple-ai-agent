import { lstat, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { invalidateWorkspaceStructureContext } from "../ai-agent/workspaceStructureContext";
import { resolveWorkspaceFilePath } from "./workspaceFilePaths";
import { resolveWorkspaceRoot } from "./workspacePaths";
import {
  workspaceSelectErrorSchema,
  workspaceSelectSuccessSchema,
  workspaceTemplateRequestSchema,
  workspaceTemplateSuccessSchema,
  workspaceValidateRequestSchema,
  type WorkspaceTemplateRequest,
  type WorkspaceTemplateSuccess,
  type WorkspaceValidateRequest,
  type WorkspaceSelectError,
  type WorkspaceSelectSuccess,
} from "./workspaceSchemas";

export type WorkspaceApiOptions = {
  selectDirectory(): Promise<string>;
};

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Workspace selection failed";
}

function workspaceErrorResponse(message: string, status: number): Response {
  const body: WorkspaceSelectError = workspaceSelectErrorSchema.parse({
    code: "workspace_selection_failed",
    message,
  });

  return jsonResponse(body, status);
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

async function validateWorkspaceRoot(workspaceRoot: string): Promise<WorkspaceSelectSuccess> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);

  return workspaceSelectSuccessSchema.parse({
    workspaceRoot: resolvedWorkspaceRoot,
  });
}

const newWorkspaceTemplate = {
  directories: ["notes", "tasks", "tasks/open", "tasks/done"],
  files: [
    {
      path: "AGENTS.md",
      content: `# AGENTS.md

## Project Notes

- Describe the purpose of this workspace here.
- Keep task notes under \`tasks/open/\` and completed notes under \`tasks/done/\`.
- Use \`notes/\` for free-form research and working notes.
`,
    },
  ],
} as const;

async function applyNewWorkspaceTemplate(
  request: WorkspaceTemplateRequest,
): Promise<WorkspaceTemplateSuccess> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(request.workspaceRoot);
  const createdDirectories: string[] = [];
  const createdFiles: string[] = [];
  const skippedExisting: string[] = [];

  for (const directoryPath of newWorkspaceTemplate.directories) {
    const resolved = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, directoryPath, {
      rejectHiddenSegments: true,
    });

    if (await pathExists(resolved.absolutePath)) {
      skippedExisting.push(resolved.workspaceRelativePath);
      continue;
    }

    await mkdir(resolved.absolutePath);
    createdDirectories.push(resolved.workspaceRelativePath);
  }

  for (const file of newWorkspaceTemplate.files) {
    const resolved = await resolveWorkspaceFilePath(resolvedWorkspaceRoot, file.path, {
      rejectHiddenSegments: true,
    });

    if (await pathExists(resolved.absolutePath)) {
      throw Object.assign(
        new Error(`Template target already exists: ${resolved.workspaceRelativePath}`),
        { status: 409 },
      );
    }

    await mkdir(path.dirname(resolved.absolutePath), { recursive: true });
    await writeFile(resolved.absolutePath, file.content, { flag: "wx" });
    createdFiles.push(resolved.workspaceRelativePath);
  }

  invalidateWorkspaceStructureContext(resolvedWorkspaceRoot);

  return workspaceTemplateSuccessSchema.parse({
    createdDirectories,
    createdFiles,
    skippedExisting,
    workspaceRoot: resolvedWorkspaceRoot,
  });
}

export function createWorkspaceApiHandler(options: WorkspaceApiOptions) {
  return async function workspaceApiHandler(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return workspaceErrorResponse("Method not allowed", 405);
    }

    const { pathname } = new URL(request.url);

    if (pathname === "/api/workspace/select") {
      try {
        const selectedPath = await options.selectDirectory();
        const body = await validateWorkspaceRoot(selectedPath);

        return jsonResponse(body, 200);
      } catch (error) {
        return workspaceErrorResponse(errorMessage(error), 500);
      }
    }

    if (pathname === "/api/workspace/validate") {
      try {
        const requestBody = workspaceValidateRequestSchema.safeParse(await request.json());

        if (!requestBody.success) {
          return workspaceErrorResponse("Invalid workspace root payload", 400);
        }

        const parsedRequest: WorkspaceValidateRequest = requestBody.data;
        const body = await validateWorkspaceRoot(parsedRequest.workspaceRoot);

        return jsonResponse(body, 200);
      } catch (error) {
        return workspaceErrorResponse(errorMessage(error), 400);
      }
    }

    if (pathname === "/api/workspace/template") {
      try {
        const requestBody = workspaceTemplateRequestSchema.safeParse(await request.json());

        if (!requestBody.success) {
          return workspaceErrorResponse("Invalid workspace template payload", 400);
        }

        const body = await applyNewWorkspaceTemplate(requestBody.data);

        return jsonResponse(body, 200);
      } catch (error) {
        return workspaceErrorResponse(errorMessage(error), statusForError(error));
      }
    }

    return workspaceErrorResponse("Not found", 404);
  };
}
