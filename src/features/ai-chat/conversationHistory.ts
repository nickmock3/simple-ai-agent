import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";
import {
  conversationSchema,
  type AgentPlan,
  type Conversation,
  type EditProposal,
  type ToolActivity,
} from "./conversationSchemas";
import { applyEditProposal, createEditProposalForWorkspace, rejectEditProposal } from "./editProposalService";

export type ConversationHistoryError = {
  fileName: string;
  message: string;
};

export type ConversationHistoryOptions = {
  dataRoot: string;
  workspaceRoot: string;
};

type AppendMessageOptions = ConversationHistoryOptions & {
  content: string;
  conversationId: string;
  role: "user" | "assistant" | "system" | "tool";
};

type AppendEditProposalOptions = ConversationHistoryOptions & {
  assistantMessageId?: string;
  conversationId: string;
  diff?: string;
  newText: string;
  oldText: string;
  operation?: EditProposal["operation"];
  path: string;
  title?: string;
};

type ApplyEditProposalOptions = ConversationHistoryOptions & {
  conversationId: string;
  dirtyPaths: string[];
  proposalId: string;
};

type RejectEditProposalOptions = ConversationHistoryOptions & {
  conversationId: string;
  proposalId: string;
};

type UpdateToolActivitiesOptions = ConversationHistoryOptions & {
  conversationId: string;
  toolActivities: ToolActivity[];
};

type AppendConversationPlanOptions = ConversationHistoryOptions & {
  assistantMessageId?: string;
  conversationId: string;
  items: AgentPlan["items"];
};

export function defaultConversationDataRoot() {
  return path.resolve(process.cwd(), ".data");
}

export function workspaceIdForRoot(workspaceRoot: string): string {
  return createHash("sha256").update(path.resolve(workspaceRoot)).digest("hex").slice(0, 24);
}

function conversationFilePath(dataRoot: string, workspaceId: string, conversationId: string) {
  return path.join(dataRoot, "conversations", workspaceId, `${conversationId}.json`);
}

async function conversationDirectory(options: ConversationHistoryOptions) {
  const workspaceRoot = await resolveWorkspaceRoot(options.workspaceRoot);
  const workspaceId = workspaceIdForRoot(workspaceRoot);
  const directory = path.join(options.dataRoot, "conversations", workspaceId);
  await mkdir(directory, { recursive: true });
  return { directory, workspaceId };
}

function nowIso() {
  return new Date().toISOString();
}

function hasHiddenPathSegment(workspaceRelativePath: string): boolean {
  return workspaceRelativePath.split(/[\\/]+/).some((segment) => segment.startsWith("."));
}

async function readConversationFile(filePath: string): Promise<Conversation> {
  try {
    return conversationSchema.parse(JSON.parse(await readFile(filePath, "utf8")));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      throw new Error("Invalid conversation history file");
    }
    throw error;
  }
}

async function writeConversationFile(
  dataRoot: string,
  conversation: Conversation,
): Promise<Conversation> {
  const filePath = conversationFilePath(dataRoot, conversation.workspaceId, conversation.id);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(conversation, null, 2)}\n`, "utf8");
  return conversation;
}

export async function createConversation(
  options: ConversationHistoryOptions,
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const createdAt = nowIso();
  const conversation: Conversation = {
    createdAt,
    editProposals: [],
    id: randomUUID(),
    lastOpenedAt: createdAt,
    messages: [],
    plans: [],
    toolActivities: [],
    title: "新規会話",
    updatedAt: createdAt,
    workspaceId,
  };

  return writeConversationFile(options.dataRoot, conversation);
}

export async function appendConversationMessage(
  options: AppendMessageOptions,
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  const conversation = await readConversationFile(filePath);
  const createdAt = nowIso();
  const updated: Conversation = {
    ...conversation,
    lastOpenedAt: createdAt,
    messages: [
      ...conversation.messages,
      {
        content: options.content,
        createdAt,
        id: randomUUID(),
        role: options.role,
      },
    ],
    title:
      conversation.messages.length === 0 && options.role === "user"
        ? options.content.slice(0, 40) || conversation.title
        : conversation.title,
    updatedAt: createdAt,
  };

  return writeConversationFile(options.dataRoot, updated);
}

export async function getConversation(
  options: ConversationHistoryOptions & { conversationId: string },
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  return readConversationFile(filePath);
}

export async function appendConversationEditProposal(
  options: AppendEditProposalOptions,
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  const conversation = await readConversationFile(filePath);
  if (hasHiddenPathSegment(options.path)) {
    throw new Error("Hidden path segments are not allowed");
  }
  const proposal =
    options.diff && options.title
      ? {
          assistantMessageId: options.assistantMessageId,
          createdAt: nowIso(),
          diff: options.diff,
          id: randomUUID(),
          newText: options.newText,
          oldText: options.oldText,
          operation: options.operation ?? "edit",
          path: options.path,
          status: "pending" as const,
          title: options.title,
          updatedAt: nowIso(),
        }
      : {
          ...(await createEditProposalForWorkspace({
            newText: options.newText,
            oldText: options.oldText,
            path: options.path,
            workspaceRoot: options.workspaceRoot,
          })),
          assistantMessageId: options.assistantMessageId,
        };
  const updated: Conversation = {
    ...conversation,
    editProposals: [...conversation.editProposals, proposal],
    updatedAt: proposal.updatedAt,
  };

  return writeConversationFile(options.dataRoot, updated);
}

function updateProposal(
  conversation: Conversation,
  proposalId: string,
  updater: (proposal: EditProposal) => Promise<EditProposal> | EditProposal,
): Promise<Conversation> | Conversation {
  const proposalIndex = conversation.editProposals.findIndex((proposal) => proposal.id === proposalId);
  if (proposalIndex === -1) {
    throw new Error("Edit proposal was not found");
  }

  const updatedProposal = updater(conversation.editProposals[proposalIndex]);
  if (updatedProposal instanceof Promise) {
    return updatedProposal.then((proposal) => ({
      ...conversation,
      editProposals: conversation.editProposals.map((item, index) =>
        index === proposalIndex ? proposal : item,
      ),
      updatedAt: proposal.updatedAt,
    }));
  }

  return {
    ...conversation,
    editProposals: conversation.editProposals.map((item, index) =>
      index === proposalIndex ? updatedProposal : item,
    ),
    updatedAt: updatedProposal.updatedAt,
  };
}

export async function applyConversationEditProposal(
  options: ApplyEditProposalOptions,
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  const conversation = await readConversationFile(filePath);
  const updated = await updateProposal(conversation, options.proposalId, (proposal) =>
    applyEditProposal({
      dirtyPaths: options.dirtyPaths,
      proposal,
      workspaceRoot: options.workspaceRoot,
    }),
  );

  return writeConversationFile(options.dataRoot, updated);
}

export async function rejectConversationEditProposal(
  options: RejectEditProposalOptions,
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  const conversation = await readConversationFile(filePath);
  const updated = await updateProposal(conversation, options.proposalId, rejectEditProposal);

  return writeConversationFile(options.dataRoot, updated);
}

export async function appendConversationToolActivities(
  options: UpdateToolActivitiesOptions,
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  const conversation = await readConversationFile(filePath);
  if (options.toolActivities.length === 0) {
    return conversation;
  }
  const updated: Conversation = {
    ...conversation,
    toolActivities: [...conversation.toolActivities, ...options.toolActivities],
    updatedAt: nowIso(),
  };

  return writeConversationFile(options.dataRoot, updated);
}

export async function appendConversationPlan(
  options: AppendConversationPlanOptions,
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  const conversation = await readConversationFile(filePath);
  if (options.items.length === 0) {
    return conversation;
  }

  const now = nowIso();
  const plan: AgentPlan = {
    assistantMessageId: options.assistantMessageId,
    createdAt: now,
    id: randomUUID(),
    items: options.items,
    updatedAt: now,
  };
  const updated: Conversation = {
    ...conversation,
    plans: [...conversation.plans, plan],
    updatedAt: now,
  };

  return writeConversationFile(options.dataRoot, updated);
}

export async function touchConversation(
  options: ConversationHistoryOptions & { conversationId: string },
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  const conversation = await readConversationFile(filePath);
  const lastOpenedAt = nowIso();
  return writeConversationFile(options.dataRoot, {
    ...conversation,
    lastOpenedAt,
  });
}

export async function listConversations(
  options: ConversationHistoryOptions,
): Promise<{ conversations: Conversation[]; errors: ConversationHistoryError[] }> {
  const { directory } = await conversationDirectory(options);
  const fileNames = await readdir(directory).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  });

  const conversations: Conversation[] = [];
  const errors: ConversationHistoryError[] = [];

  for (const fileName of fileNames.filter((name) => name.endsWith(".json")).sort()) {
    try {
      conversations.push(await readConversationFile(path.join(directory, fileName)));
    } catch (error) {
      errors.push({
        fileName,
        message: error instanceof Error ? error.message : "Invalid conversation history file",
      });
    }
  }

  conversations.sort((left, right) => {
    const rightTime = Date.parse(right.lastOpenedAt || right.updatedAt);
    const leftTime = Date.parse(left.lastOpenedAt || left.updatedAt);
    return rightTime - leftTime;
  });

  return { conversations, errors };
}
