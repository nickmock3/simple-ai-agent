import { z } from "zod";
import {
  appendConversationEditProposal,
  appendConversationMessage,
  createConversation,
  defaultConversationDataRoot,
  listConversations,
  touchConversation,
} from "./conversationHistory";
import { conversationListResponseSchema } from "./conversationSchemas";

const conversationQuerySchema = z.object({
  workspaceRoot: z.string().min(1),
});

const createConversationBodySchema = z.object({
  workspaceRoot: z.string().min(1),
});

const appendMessageBodySchema = z.object({
  content: z.string().min(1),
  conversationId: z.string().min(1),
  role: z.enum(["user", "assistant", "system", "tool"]).default("user"),
  workspaceRoot: z.string().min(1),
});

const touchConversationBodySchema = z.object({
  conversationId: z.string().min(1),
  workspaceRoot: z.string().min(1),
});

const appendEditProposalBodySchema = z.object({
  conversationId: z.string().min(1),
  diff: z.string(),
  newText: z.string(),
  oldText: z.string(),
  path: z.string().min(1),
  title: z.string().min(1),
  workspaceRoot: z.string().min(1),
});

export type ConversationApiOptions = {
  dataRoot?: string;
};

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function createConversationApiHandler(options: ConversationApiOptions = {}) {
  const dataRoot = options.dataRoot ?? defaultConversationDataRoot();

  return async function conversationApiHandler(request: Request): Promise<Response> {
    if (request.method === "GET") {
      const parsedQuery = conversationQuerySchema.safeParse({
        workspaceRoot: new URL(request.url).searchParams.get("workspaceRoot") ?? "",
      });

      if (!parsedQuery.success) {
        return jsonResponse({ message: "Invalid conversation list request" }, 400);
      }

      try {
        const result = await listConversations({
          dataRoot,
          workspaceRoot: parsedQuery.data.workspaceRoot,
        });
        return jsonResponse(
          conversationListResponseSchema.parse({
            activeConversation: result.conversations[0] ?? null,
            conversations: result.conversations,
            errors: result.errors,
          }),
          200,
        );
      } catch (error) {
        return jsonResponse({ message: errorMessage(error, "Conversation list failed") }, 400);
      }
    }

    if (request.method === "POST") {
      try {
        const parsedBody = createConversationBodySchema.safeParse(await request.json());
        if (!parsedBody.success) {
          return jsonResponse({ message: "Invalid conversation create request" }, 400);
        }

        const conversation = await createConversation({
          dataRoot,
          workspaceRoot: parsedBody.data.workspaceRoot,
        });
        return jsonResponse({ conversation }, 201);
      } catch (error) {
        return jsonResponse({ message: errorMessage(error, "Conversation create failed") }, 400);
      }
    }

    if (request.method === "PATCH") {
      try {
        const body = await request.json();
        if (body?.action === "appendMessage") {
          const parsedBody = appendMessageBodySchema.safeParse(body);
          if (!parsedBody.success) {
            return jsonResponse({ message: "Invalid conversation message request" }, 400);
          }

          const conversation = await appendConversationMessage({
            content: parsedBody.data.content,
            conversationId: parsedBody.data.conversationId,
            dataRoot,
            role: parsedBody.data.role,
            workspaceRoot: parsedBody.data.workspaceRoot,
          });
          return jsonResponse({ conversation }, 200);
        }

        if (body?.action === "touch") {
          const parsedBody = touchConversationBodySchema.safeParse(body);
          if (!parsedBody.success) {
            return jsonResponse({ message: "Invalid conversation touch request" }, 400);
          }

          const conversation = await touchConversation({
            conversationId: parsedBody.data.conversationId,
            dataRoot,
            workspaceRoot: parsedBody.data.workspaceRoot,
          });
          return jsonResponse({ conversation }, 200);
        }

        if (body?.action === "appendEditProposal") {
          const parsedBody = appendEditProposalBodySchema.safeParse(body);
          if (!parsedBody.success) {
            return jsonResponse({ message: "Invalid edit proposal request" }, 400);
          }

          const conversation = await appendConversationEditProposal({
            conversationId: parsedBody.data.conversationId,
            dataRoot,
            diff: parsedBody.data.diff,
            newText: parsedBody.data.newText,
            oldText: parsedBody.data.oldText,
            path: parsedBody.data.path,
            title: parsedBody.data.title,
            workspaceRoot: parsedBody.data.workspaceRoot,
          });
          return jsonResponse({ conversation }, 200);
        }

        return jsonResponse({ message: "Invalid conversation action" }, 400);
      } catch (error) {
        return jsonResponse({ message: errorMessage(error, "Conversation update failed") }, 400);
      }
    }

    return jsonResponse({ message: "Method not allowed" }, 405);
  };
}
