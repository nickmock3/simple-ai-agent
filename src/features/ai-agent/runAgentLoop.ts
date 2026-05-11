import { streamText as defaultStreamText, type ModelMessage, type ToolSet } from "ai";
import {
  createAgentTools,
  type AgentToolPlugin,
  type AgentToolServices,
  type CreateAgentToolsOptions,
} from "./agentTools";
import type { AgentProfile } from "./agentProfiles";
import type { ModelProvider } from "./modelProvider";
import {
  loadRecentTextFilesContext as defaultLoadRecentTextFilesContext,
  type LoadRecentTextFilesContextOptions,
  type RecentTextFilesContext,
} from "./recentTextFilesContext";
import {
  getWorkspaceStructureContext,
  type LoadWorkspaceStructureContextOptions,
  type WorkspaceStructureContext,
} from "./workspaceStructureContext";
import {
  composeAgentSystemPrompt,
  loadWorkspaceAgentsInstructions,
  type AgentRuntimeContext,
  type LoadWorkspaceAgentsInstructionsOptions,
  type WorkspaceInstructions,
} from "./workspaceInstructions";

export type AgentLoopEvent =
  | { text: string; type: "text-delta" }
  | { input: unknown; toolCallId: string; toolName: string; type: "tool-call" }
  | { output: unknown; toolCallId: string; toolName: string; type: "tool-result" }
  | { finishReason: unknown; totalUsage: unknown; type: "finish" };

type StreamTextFunction = (options: {
  activeTools?: string[];
  maxOutputTokens?: number;
  messages: ModelMessage[];
  model: unknown;
  stopWhen?: AgentProfile["stopWhen"];
  system: string;
  temperature?: number;
  tools: ToolSet;
}) => {
  fullStream: AsyncIterable<unknown>;
};

export type RunAgentLoopOptions = {
  createTools?: (options: CreateAgentToolsOptions) => ToolSet;
  loadWorkspaceInstructions?: (
    options: LoadWorkspaceAgentsInstructionsOptions,
  ) => Promise<WorkspaceInstructions>;
  loadWorkspaceStructureContext?: (
    options: LoadWorkspaceStructureContextOptions,
  ) => Promise<WorkspaceStructureContext>;
  loadRecentTextFilesContext?: (
    options: LoadRecentTextFilesContextOptions,
  ) => Promise<RecentTextFilesContext>;
  messages: ModelMessage[];
  modelProvider: ModelProvider;
  plugins?: AgentToolPlugin[];
  profile: AgentProfile;
  runtimeContext?: AgentRuntimeContext;
  streamText?: StreamTextFunction;
  toolServices?: AgentToolServices;
  workspaceRoot: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function mapStreamPart(part: unknown): AgentLoopEvent | null {
  if (!isRecord(part)) {
    return null;
  }

  if (part.type === "text-delta" && typeof part.text === "string") {
    return { text: part.text, type: "text-delta" };
  }

  if (
    part.type === "tool-call" &&
    typeof part.toolCallId === "string" &&
    typeof part.toolName === "string"
  ) {
    return {
      input: part.input ?? part.args,
      toolCallId: part.toolCallId,
      toolName: part.toolName,
      type: "tool-call",
    };
  }

  if (
    part.type === "tool-result" &&
    typeof part.toolCallId === "string" &&
    typeof part.toolName === "string"
  ) {
    return {
      output: part.output ?? part.result,
      toolCallId: part.toolCallId,
      toolName: part.toolName,
      type: "tool-result",
    };
  }

  if (part.type === "finish") {
    return {
      finishReason: part.finishReason,
      totalUsage: part.totalUsage,
      type: "finish",
    };
  }

  return null;
}

function validateActiveTools(profile: AgentProfile, tools: ToolSet): void {
  const unknownToolNames = profile.activeTools.filter(
    (toolName) => !Object.prototype.hasOwnProperty.call(tools, toolName),
  );
  if (unknownToolNames.length > 0) {
    throw new Error(`Agent profile "${profile.id}" references unknown tools: ${unknownToolNames.join(", ")}`);
  }
}

export async function* runAgentLoop(options: RunAgentLoopOptions): AsyncGenerator<AgentLoopEvent> {
  const streamText = options.streamText ?? (defaultStreamText as unknown as StreamTextFunction);
  const createTools = options.createTools ?? createAgentTools;
  const loadWorkspaceInstructions =
    options.loadWorkspaceInstructions ?? loadWorkspaceAgentsInstructions;
  const loadWorkspaceStructureContext =
    options.loadWorkspaceStructureContext ?? getWorkspaceStructureContext;
  const loadRecentTextFilesContext =
    options.loadRecentTextFilesContext ?? defaultLoadRecentTextFilesContext;
  const workspaceInstructions = await loadWorkspaceInstructions({
    workspaceRoot: options.workspaceRoot,
  });
  const workspaceStructureContext =
    options.loadWorkspaceStructureContext === undefined
      ? await loadWorkspaceStructureContext({ workspaceRoot: options.workspaceRoot }).catch(() => undefined)
      : await loadWorkspaceStructureContext({ workspaceRoot: options.workspaceRoot });
  const recentTextFilesContext =
    options.loadRecentTextFilesContext === undefined
      ? await loadRecentTextFilesContext({ workspaceRoot: options.workspaceRoot }).catch(() => undefined)
      : await loadRecentTextFilesContext({ workspaceRoot: options.workspaceRoot });
  const tools = createTools({
    ...options.toolServices,
    plugins: options.plugins,
    workspaceRoot: options.workspaceRoot,
  });
  validateActiveTools(options.profile, tools);
  const result = streamText({
    activeTools: options.profile.activeTools,
    maxOutputTokens: options.profile.maxOutputTokens,
    messages: options.messages,
    model: options.modelProvider.getLanguageModel(options.profile.model),
    stopWhen: options.profile.stopWhen,
    system: composeAgentSystemPrompt({
      profileSystemPrompt: options.profile.systemPrompt,
      recentTextFilesContext,
      runtimeContext: options.runtimeContext,
      workspaceInstructions,
      workspaceStructureContext,
    }),
    temperature: options.profile.temperature,
    tools,
  });

  for await (const part of result.fullStream) {
    const event = mapStreamPart(part);
    if (event) {
      yield event;
    }
  }
}
