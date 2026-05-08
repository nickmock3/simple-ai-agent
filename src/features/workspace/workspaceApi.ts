import { resolveWorkspaceRoot } from "./workspacePaths";
import {
  workspaceSelectErrorSchema,
  workspaceSelectSuccessSchema,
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

export function createWorkspaceApiHandler(options: WorkspaceApiOptions) {
  return async function workspaceApiHandler(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return jsonResponse(
        { code: "workspace_selection_failed", message: "Method not allowed" },
        405,
      );
    }

    try {
      const selectedPath = await options.selectDirectory();
      const workspaceRoot = await resolveWorkspaceRoot(selectedPath);
      const body: WorkspaceSelectSuccess = workspaceSelectSuccessSchema.parse({
        workspaceRoot,
      });

      return jsonResponse(body, 200);
    } catch (error) {
      const body: WorkspaceSelectError = workspaceSelectErrorSchema.parse({
        code: "workspace_selection_failed",
        message: errorMessage(error),
      });

      return jsonResponse(body, 500);
    }
  };
}
