import { z } from "zod";

export const conversationMessageSchema = z.object({
  content: z.string(),
  createdAt: z.string().datetime(),
  id: z.string().min(1),
  role: z.enum(["user", "assistant", "system", "tool"]),
});

export const editProposalSchema = z.object({
  assistantMessageId: z.string().min(1).optional(),
  createdAt: z.string().datetime(),
  diff: z.string(),
  id: z.string().min(1),
  newText: z.string(),
  oldText: z.string(),
  operation: z.enum(["edit", "create", "createDirectory"]).default("edit"),
  path: z.string().min(1),
  status: z.enum(["pending", "applied", "rejected", "conflict"]).default("pending"),
  title: z.string().min(1),
  updatedAt: z.string().datetime(),
});

export const toolActivitySchema = z.object({
  assistantMessageId: z.string().min(1).optional(),
  createdAt: z.string().datetime(),
  detail: z.string().min(1).optional(),
  id: z.string().min(1),
  label: z.string().min(1),
  status: z.enum(["running", "completed", "failed"]),
  toolCallId: z.string().min(1),
  toolName: z.string().min(1),
});

export const planItemStatusSchema = z.enum([
  "pending",
  "in_progress",
  "completed",
  "blocked",
  "skipped",
]);

export const planItemSchema = z.object({
  detail: z.string().min(1).optional(),
  id: z.string().min(1),
  status: planItemStatusSchema,
  title: z.string().min(1),
});

export const agentPlanSchema = z
  .object({
    assistantMessageId: z.string().min(1).optional(),
    createdAt: z.string().datetime(),
    id: z.string().min(1),
    items: z.array(planItemSchema).min(1),
    updatedAt: z.string().datetime(),
  })
  .refine(
    (plan) => plan.items.filter((item) => item.status === "in_progress").length <= 1,
    "Only one plan item can be in_progress",
  );

export const conversationSchema = z.object({
  createdAt: z.string().datetime(),
  editProposals: z.array(editProposalSchema),
  id: z.string().min(1),
  lastOpenedAt: z.string().datetime(),
  messages: z.array(conversationMessageSchema),
  plans: z.array(agentPlanSchema).default([]),
  toolActivities: z.array(toolActivitySchema).default([]),
  title: z.string().min(1),
  updatedAt: z.string().datetime(),
  workspaceId: z.string().min(1),
});

export const conversationListResponseSchema = z.object({
  activeConversation: conversationSchema.nullable(),
  conversations: z.array(conversationSchema),
  errors: z.array(
    z.object({
      fileName: z.string(),
      message: z.string(),
    }),
  ),
});

export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationMessage = z.infer<typeof conversationMessageSchema>;
export type ConversationListResponse = z.infer<typeof conversationListResponseSchema>;
export type EditProposal = z.infer<typeof editProposalSchema>;
export type AgentPlan = z.infer<typeof agentPlanSchema>;
export type PlanItem = z.infer<typeof planItemSchema>;
export type ToolActivity = z.infer<typeof toolActivitySchema>;
