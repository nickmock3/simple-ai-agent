import { resolveWorkspaceRoot } from "./workspacePaths";
import {
  workspaceSelectErrorSchema,
  workspaceSelectSuccessSchema,
  workspaceValidateRequestSchema,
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

async function validateWorkspaceRoot(workspaceRoot: string): Promise<WorkspaceSelectSuccess> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);

  return workspaceSelectSuccessSchema.parse({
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

    return workspaceErrorResponse("Not found", 404);
  };
}
