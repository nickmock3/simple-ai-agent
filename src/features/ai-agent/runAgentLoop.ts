import { streamText as defaultStreamText, type ModelMessage, type ToolSet } from "ai";
import {
  createAgentTools,
  type AgentToolPlugin,
  type AgentToolServices,
  type CreateAgentToolsOptions,
  type SpawnSubAgentToolInput,
  type SpawnSubAgentToolOutput,
} from "./agentTools";
import {
  createAgentSkillRegistry,
  type AgentSkill,
  type AgentSkillPlugin,
  type AgentSkillRegistry,
} from "./agentSkills";
import {
  getSubAgentProfile,
  selectProfileTools,
  type AgentProfile,
} from "./agentProfiles";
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
  prepareStep?: (options: {
    experimental_context?: unknown;
    messages: ModelMessage[];
    model: unknown;
    stepNumber: number;
    steps: unknown[];
  }) =>
    | Promise<{
        system?: string;
      }>
    | {
        system?: string;
      };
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
  skillPlugins?: AgentSkillPlugin[];
  profile: AgentProfile;
  runtimeContext?: AgentRuntimeContext;
  streamText?: StreamTextFunction;
  subAgentDepth?: number;
  maxSubAgentSpawns?: number;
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

const DEFAULT_MAX_SUB_AGENT_SPAWNS = 2;

function createSubAgentMessages(input: SpawnSubAgentToolInput): ModelMessage[] {
  return [
    {
      content: [`Purpose: ${input.purpose}`, "", input.prompt].join("\n"),
      role: "user",
    },
  ];
}

function resolveActiveSkills(
  activeSkillIds: Set<string>,
  skillRegistry: AgentSkillRegistry,
): AgentSkill[] {
  const activeSkills: AgentSkill[] = [];
  for (const skillId of activeSkillIds) {
    const skill = skillRegistry.getSkill(skillId);
    if (skill) {
      activeSkills.push(skill);
    }
  }
  return activeSkills;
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
  let subAgentSpawnCount = 0;
  const subAgentDepth = options.subAgentDepth ?? 0;
  const maxSubAgentSpawns = options.maxSubAgentSpawns ?? DEFAULT_MAX_SUB_AGENT_SPAWNS;
  const activeSkillIds = new Set<string>();
  const skillRegistry = createAgentSkillRegistry({
    plugins: options.skillPlugins,
    workspaceRoot: options.workspaceRoot,
  });

  const spawnSubAgent =
    subAgentDepth === 0
      ? async (input: SpawnSubAgentToolInput): Promise<SpawnSubAgentToolOutput> => {
          const profile = getSubAgentProfile(input.profileId);
          if (!profile) {
            return {
              message: `Unknown sub-agent profile: ${input.profileId}`,
              profileId: input.profileId,
              status: "error",
            };
          }
          if (subAgentSpawnCount >= maxSubAgentSpawns) {
            return {
              message: `Sub-agent spawn limit exceeded: ${maxSubAgentSpawns}`,
              profileId: input.profileId,
              status: "error",
            };
          }
          subAgentSpawnCount += 1;

          let summary = "";
          try {
            for await (const event of runAgentLoop({
              createTools,
              loadRecentTextFilesContext: options.loadRecentTextFilesContext,
              loadWorkspaceInstructions: options.loadWorkspaceInstructions,
              loadWorkspaceStructureContext: options.loadWorkspaceStructureContext,
              maxSubAgentSpawns: 0,
              messages: createSubAgentMessages(input),
              modelProvider: options.modelProvider,
              plugins: options.plugins,
              skillPlugins: options.skillPlugins,
              profile: {
                ...profile,
                model: options.profile.model,
              },
              runtimeContext: options.runtimeContext,
              streamText,
              subAgentDepth: subAgentDepth + 1,
              toolServices: options.toolServices,
              workspaceRoot: options.workspaceRoot,
            })) {
              if (event.type === "text-delta") {
                summary += event.text;
              }
            }
          } catch (error) {
            return {
              message: error instanceof Error ? error.message : "Sub-agent execution failed",
              profileId: input.profileId,
              status: "error",
            };
          }

          return {
            profileId: input.profileId,
            status: "completed",
            summary: summary.trim(),
          };
        }
      : undefined;
  const spawnSubAgentService =
    subAgentDepth === 0 ? (options.toolServices?.spawnSubAgent ?? spawnSubAgent) : undefined;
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
    activeSkillIds,
    plugins: options.plugins,
    skillPlugins: options.skillPlugins,
    skillRegistry,
    spawnSubAgent: spawnSubAgentService,
    workspaceRoot: options.workspaceRoot,
  });
  const profileTools = selectProfileTools(options.profile, tools);
  const composeSystem = () =>
    composeAgentSystemPrompt({
      activeSkills: resolveActiveSkills(activeSkillIds, skillRegistry),
      profileSystemPrompt: options.profile.systemPrompt,
      recentTextFilesContext,
      runtimeContext: options.runtimeContext,
      workspaceInstructions,
      workspaceStructureContext,
    });
  const result = streamText({
    activeTools: options.profile.activeTools,
    maxOutputTokens: options.profile.maxOutputTokens,
    messages: options.messages,
    model: options.modelProvider.getLanguageModel(options.profile.model),
    prepareStep: () => ({
      system: composeSystem(),
    }),
    stopWhen: options.profile.stopWhen,
    system: composeSystem(),
    temperature: options.profile.temperature,
    tools: profileTools,
  });

  for await (const part of result.fullStream) {
    const event = mapStreamPart(part);
    if (event) {
      yield event;
    }
  }
}
