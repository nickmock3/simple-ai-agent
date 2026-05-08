import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";
import { conversationSchema, type Conversation } from "./conversationSchemas";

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
  conversationId: string;
  diff: string;
  newText: string;
  oldText: string;
  path: string;
  title: string;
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

export async function appendConversationEditProposal(
  options: AppendEditProposalOptions,
): Promise<Conversation> {
  const { workspaceId } = await conversationDirectory(options);
  const filePath = conversationFilePath(options.dataRoot, workspaceId, options.conversationId);
  const conversation = await readConversationFile(filePath);
  const createdAt = nowIso();
  const updated: Conversation = {
    ...conversation,
    editProposals: [
      ...conversation.editProposals,
      {
        createdAt,
        diff: options.diff,
        id: randomUUID(),
        newText: options.newText,
        oldText: options.oldText,
        path: options.path,
        status: "pending",
        title: options.title,
        updatedAt: createdAt,
      },
    ],
    updatedAt: createdAt,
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
