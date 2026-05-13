import { z } from "zod";
import {
  deleteUserWorkspaceTemplate,
  listWorkspaceTemplates,
  saveUserWorkspaceTemplate,
} from "./workspaceTemplateStore";

export type WorkspaceTemplateApiOptions = {
  dataRoot?: string;
};

const saveWorkspaceTemplateBodySchema = z.object({
  items: z.array(
    z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("directory"),
        path: z.string().min(1),
      }),
      z.object({
        content: z.string(),
        kind: z.literal("file"),
        path: z.string().min(1),
      }),
    ]),
  ),
  name: z.string(),
});

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

function requestMessage(error: unknown, fallbackMessage: string): string {
  return error instanceof Error ? error.message : fallbackMessage;
}

function statusForError(error: unknown): number {
  if (
    error instanceof Error &&
    /^Built-in templates cannot be (edited|deleted)$/.test(error.message)
  ) {
    return 409;
  }

  return 400;
}

function templateIdFromRequest(request: Request): string | null {
  const { pathname } = new URL(request.url);
  const prefix = "/api/workspace/templates/";

  if (!pathname.startsWith(prefix)) {
    return null;
  }

  const templateId = decodeURIComponent(pathname.slice(prefix.length));
  return templateId.trim() ? templateId : null;
}

export function createWorkspaceTemplateApiHandler(
  options: WorkspaceTemplateApiOptions = {},
) {
  return async function workspaceTemplateApiHandler(
    request: Request,
  ): Promise<Response> {
    if (request.method === "GET") {
      try {
        return jsonResponse(
          { templates: await listWorkspaceTemplates({ dataRoot: options.dataRoot }) },
          200,
        );
      } catch (error) {
        return jsonResponse(
          { message: requestMessage(error, "Workspace template list failed") },
          400,
        );
      }
    }

    if (request.method === "PUT") {
      const templateId = templateIdFromRequest(request);
      if (!templateId) {
        return jsonResponse({ message: "Invalid workspace template ID" }, 400);
      }

      try {
        const parsedBody = saveWorkspaceTemplateBodySchema.safeParse(
          await request.json(),
        );
        if (!parsedBody.success) {
          return jsonResponse(
            { message: "Invalid workspace template request" },
            400,
          );
        }

        const template = await saveUserWorkspaceTemplate({
          dataRoot: options.dataRoot,
          template: { ...parsedBody.data, id: templateId },
        });

        return jsonResponse({ template }, 200);
      } catch (error) {
        return jsonResponse(
          { message: requestMessage(error, "Workspace template save failed") },
          statusForError(error),
        );
      }
    }

    if (request.method === "DELETE") {
      const templateId = templateIdFromRequest(request);
      if (!templateId) {
        return jsonResponse({ message: "Invalid workspace template ID" }, 400);
      }

      try {
        await deleteUserWorkspaceTemplate({
          dataRoot: options.dataRoot,
          templateId,
        });

        return jsonResponse({ ok: true }, 200);
      } catch (error) {
        return jsonResponse(
          { message: requestMessage(error, "Workspace template delete failed") },
          statusForError(error),
        );
      }
    }

    return jsonResponse({ message: "Method not allowed" }, 405);
  };
}
