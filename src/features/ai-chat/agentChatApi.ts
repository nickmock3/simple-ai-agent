import { randomUUID } from "node:crypto";
import type { ModelMessage } from "ai";
import { z } from "zod";
import { mainAgentProfile, type AgentProfile } from "../ai-agent/agentProfiles";
import {
  createLlmProviderPlugins,
  createLlmModelProvider,
  resolveChatModelSelection,
  type LlmProviderPlugin,
  type ModelProvider,
  type ResolvedChatModelSelection,
} from "../ai-agent/modelProvider";
import { createLlmSecretStore, type LlmSecretStore } from "../ai-agent/llmSecretStore";
import { readLlmProviderConfig, type LlmProviderConfig } from "../ai-agent/runtimeEnv";
import {
  type AgentLoopEvent,
  runAgentLoop as defaultRunAgentLoop,
  type RunAgentLoopOptions,
} from "../ai-agent/runAgentLoop";
import {
  appendConversationEditProposal,
  appendConversationMessage,
  appendConversationPlan,
  appendConversationToolActivities,
  createConversation,
  defaultConversationDataRoot,
  getConversation,
} from "./conversationHistory";
import {
  conversationSchema,
  editProposalSchema,
  planItemSchema,
  type Conversation,
  type PlanItem,
  type ToolActivity,
} from "./conversationSchemas";
import { summarizeToolActivity, updateToolActivityRecord } from "./toolActivity";

const agentChatBodySchema = z.object({
  content: z.string().min(1),
  conversationId: z.string().min(1).optional(),
  modelSelection: z
    .object({
      modelId: z.string().min(1),
      providerId: z.string().min(1),
    })
    .optional(),
  workspaceRoot: z.string().min(1),
});

type RunAgentLoopFunction = (
  options: RunAgentLoopOptions,
) => AsyncGenerator<AgentLoopEvent> | AsyncIterable<AgentLoopEvent>;

type ModelProviderFactory = (selection: ResolvedChatModelSelection) => ModelProvider;

export type AgentChatApiOptions = {
  dataRoot?: string;
  llmProviderConfig?: LlmProviderConfig;
  llmProviderPlugins?: LlmProviderPlugin[];
  modelProvider?: ModelProvider;
  modelProviderFactory?: ModelProviderFactory;
  runAgentLoop?: RunAgentLoopFunction;
  secretStore?: LlmSecretStore;
};

function jsonResponse<TBody>(body: TBody, status: number): Response {
  return Response.json(body, { status });
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function toModelMessages(conversation: Conversation): ModelMessage[] {
  return conversation.messages.flatMap((message): ModelMessage[] => {
    if (message.role === "user") {
      return [{ content: message.content, role: "user" }];
    }
    if (message.role === "assistant") {
      return [{ content: message.content, role: "assistant" }];
    }
    if (message.role === "system") {
      return [{ content: message.content, role: "system" }];
    }
    return [];
  });
}

function isEditProposalLike(value: unknown) {
  return editProposalSchema
    .pick({
      diff: true,
      newText: true,
      oldText: true,
      operation: true,
      path: true,
      title: true,
    })
    .partial({ operation: true })
    .safeParse(value);
}

function wantsNdjson(request: Request): boolean {
  return request.headers.get("accept")?.includes("application/x-ndjson") ?? false;
}

function encodeNdjsonLine(value: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(value)}\n`);
}

function activityListFromMap(
  activityMap: Map<string, ToolActivity>,
  assistantMessageId: string,
): ToolActivity[] {
  return Array.from(activityMap.values())
    .map((activity) => ({
      ...activity,
      assistantMessageId,
    }))
    .sort((left, right) => {
      const leftTime = Date.parse(left.createdAt);
      const rightTime = Date.parse(right.createdAt);
      return leftTime - rightTime;
    });
}

function parsePlanUpdate(value: unknown): PlanItem[] | null {
  const parsed = z
    .object({ items: z.array(planItemSchema).min(1) })
    .refine(
      (plan) => plan.items.filter((item) => item.status === "in_progress").length <= 1,
      "Only one plan item can be in_progress",
    )
    .safeParse(value);
  return parsed.success ? parsed.data.items : null;
}

function resolveModelProvider(
  options: AgentChatApiOptions,
  selection: ResolvedChatModelSelection,
): ModelProvider {
  if (options.modelProvider) {
    return options.modelProvider;
  }

  if (options.modelProviderFactory) {
    return options.modelProviderFactory(selection);
  }

  return createLlmModelProvider(selection);
}

function selectedProfile(selection: ResolvedChatModelSelection): AgentProfile {
  return {
    ...mainAgentProfile,
    model: selection.modelId,
  };
}

async function resolveSecretBackedProviderConfig(
  config: LlmProviderConfig,
  secretStore: LlmSecretStore,
): Promise<LlmProviderConfig> {
  return {
    ...config,
    providers: {
      anthropic: {
        ...config.providers.anthropic,
        apiKey:
          config.providers.anthropic.apiKey ??
          await secretStore.getApiKey("anthropic") ??
          undefined,
      },
      deepseek: {
        ...config.providers.deepseek,
        apiKey:
          config.providers.deepseek.apiKey ??
          await secretStore.getApiKey("deepseek") ??
          undefined,
      },
      gemini: {
        ...config.providers.gemini,
        apiKey:
          config.providers.gemini.apiKey ??
          await secretStore.getApiKey("gemini") ??
          undefined,
      },
      openai: {
        ...config.providers.openai,
        apiKey:
          config.providers.openai.apiKey ??
          await secretStore.getApiKey("openai") ??
          undefined,
      },
    },
  };
}

export function createAgentChatApiHandler(options: AgentChatApiOptions = {}) {
  const dataRoot = options.dataRoot ?? defaultConversationDataRoot();
  const baseLlmProviderConfig = options.llmProviderConfig ?? readLlmProviderConfig();
  const secretStore =
    options.secretStore ??
    createLlmSecretStore({ env: options.llmProviderConfig ? {} : process.env });
  const runAgentLoop = options.runAgentLoop ?? defaultRunAgentLoop;

  return async function agentChatApiHandler(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return jsonResponse({ message: "Method not allowed" }, 405);
    }

    try {
      const parsedBody = agentChatBodySchema.safeParse(await request.json());
      if (!parsedBody.success) {
        return jsonResponse({ message: "Invalid chat message request" }, 400);
      }

      const llmProviderConfig = await resolveSecretBackedProviderConfig(
        baseLlmProviderConfig,
        secretStore,
      );
      const llmProviderPlugins =
        options.llmProviderPlugins ?? createLlmProviderPlugins({ config: llmProviderConfig });
      const selection = resolveChatModelSelection({
        config: llmProviderConfig,
        plugins: llmProviderPlugins,
        requestedSelection: parsedBody.data.modelSelection,
        requireTools: true,
      });
      const modelProvider = resolveModelProvider(options, selection);
      const profile = selectedProfile(selection);

      const baseConversation = parsedBody.data.conversationId
        ? await getConversation({
            conversationId: parsedBody.data.conversationId,
            dataRoot,
            workspaceRoot: parsedBody.data.workspaceRoot,
          })
        : await createConversation({
            dataRoot,
            workspaceRoot: parsedBody.data.workspaceRoot,
          });
      const withUserMessage = await appendConversationMessage({
        content: parsedBody.data.content,
        conversationId: baseConversation.id,
        dataRoot,
        role: "user",
        workspaceRoot: parsedBody.data.workspaceRoot,
      });

      const ndjsonRequested = wantsNdjson(request);
      const activityMap = new Map<string, ToolActivity>();

      const runAndPersist = async (emit?: (event: unknown) => void) => {
        let assistantContent = "";
        const editProposals: Array<z.infer<typeof editProposalSchema>> = [];
        let currentPlanItems: PlanItem[] | null = null;

        for await (const event of runAgentLoop({
          messages: toModelMessages(withUserMessage),
          modelProvider,
          profile,
          workspaceRoot: parsedBody.data.workspaceRoot,
        })) {
          if (event.type === "text-delta") {
            assistantContent += event.text;
            emit?.({ text: event.text, type: "text-delta" });
            continue;
          }

          if (event.type === "tool-call" || event.type === "tool-result") {
            if (event.type === "tool-result" && event.toolName === "UpdatePlan") {
              const planItems = parsePlanUpdate(event.output);
              if (planItems) {
                currentPlanItems = planItems;
                emit?.({
                  plan: { items: planItems },
                  type: "plan-update",
                });
              }
              continue;
            }

            const previousActivity = activityMap.get(event.toolCallId);
            const summary = summarizeToolActivity(
              event,
              previousActivity
                ? {
                    detail: previousActivity.detail,
                    label: previousActivity.label,
                    status: previousActivity.status,
                    toolCallId: previousActivity.toolCallId,
                    toolName: previousActivity.toolName,
                  }
                : undefined,
            );

            if (summary) {
              const nextActivity = updateToolActivityRecord(previousActivity, summary);
              activityMap.set(event.toolCallId, nextActivity);
              emit?.({
                activity: summary,
                type: "tool-activity",
              });
            }
          }

          if (
            event.type === "tool-result" &&
            (event.toolName === "Edit" ||
              event.toolName === "Create" ||
              event.toolName === "CreateDirectory")
          ) {
            const parsedProposal = isEditProposalLike(event.output);
            if (parsedProposal.success) {
              editProposals.push(
                editProposalSchema.parse({
                  ...parsedProposal.data,
                  createdAt: new Date().toISOString(),
                  id: randomUUID(),
                  status: "pending",
                  updatedAt: new Date().toISOString(),
                }),
              );
            }
          }
        }

        let updatedConversation = withUserMessage;
        if (
          assistantContent.trim() ||
          activityMap.size > 0 ||
          editProposals.length > 0 ||
          currentPlanItems
        ) {
          updatedConversation = await appendConversationMessage({
            content: assistantContent,
            conversationId: updatedConversation.id,
            dataRoot,
            role: "assistant",
            workspaceRoot: parsedBody.data.workspaceRoot,
          });
        }

        const assistantMessage = updatedConversation.messages.at(-1);
        if (assistantMessage?.role === "assistant") {
          for (const proposal of editProposals) {
            updatedConversation = await appendConversationEditProposal({
              assistantMessageId: assistantMessage.id,
              conversationId: updatedConversation.id,
              dataRoot,
              diff: proposal.diff,
              newText: proposal.newText,
              oldText: proposal.oldText,
              operation: proposal.operation,
              path: proposal.path,
              title: proposal.title,
              workspaceRoot: parsedBody.data.workspaceRoot,
            });
          }

          updatedConversation = await appendConversationToolActivities({
            conversationId: updatedConversation.id,
            dataRoot,
            toolActivities: activityListFromMap(activityMap, assistantMessage.id),
            workspaceRoot: parsedBody.data.workspaceRoot,
          });

          if (currentPlanItems) {
            updatedConversation = await appendConversationPlan({
              assistantMessageId: assistantMessage.id,
              conversationId: updatedConversation.id,
              dataRoot,
              items: currentPlanItems,
              workspaceRoot: parsedBody.data.workspaceRoot,
            });
          }
        }

        const parsedConversation = conversationSchema.parse(updatedConversation);
        emit?.({ conversation: parsedConversation, type: "conversation" });
        return parsedConversation;
      };

      if (ndjsonRequested) {
        const stream = new ReadableStream({
          async start(controller) {
            try {
              await runAndPersist((event) => {
                controller.enqueue(encodeNdjsonLine(event));
              });
              controller.close();
            } catch (error) {
              controller.enqueue(
                encodeNdjsonLine({
                  message: errorMessage(error, "Chat message failed"),
                  type: "error",
                }),
              );
              controller.close();
            }
          },
        });

        return new Response(stream, {
          headers: { "content-type": "application/x-ndjson; charset=utf-8" },
          status: 200,
        });
      }

      const conversation = await runAndPersist();
      return jsonResponse({ conversation }, 200);
    } catch (error) {
      return jsonResponse({ message: errorMessage(error, "Chat message failed") }, 400);
    }
  };
}
