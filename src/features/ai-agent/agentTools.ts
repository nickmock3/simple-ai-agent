import { tool, type ToolSet } from "ai";
import { z } from "zod";
import {
  createDirectoryProposalForWorkspace,
  createFileProposalForWorkspace,
  createEditProposalForWorkspace,
  type CreateDirectoryProposalInput,
  type CreateFileProposalInput,
  type CreateEditProposalInput,
} from "../ai-chat/editProposalService";
import {
  editProposalSchema,
  planItemSchema,
  type EditProposal,
  type PlanItem,
} from "../ai-chat/conversationSchemas";
import {
  globToolInputSchema,
  grepToolInputSchema,
  readToolInputSchema,
  readWorkspaceFile,
  searchToolInputSchema,
  type ReadToolInput,
  type ReadToolOutput,
} from "../ai-tools/ripgrepTools";
import {
  localWorkspaceSearchStore,
  type WorkspaceSearchStore,
} from "../workspace/workspaceSearchStore";
import {
  createAgentSkillRegistry,
  type AgentSkillMetadata,
  type AgentSkillPlugin,
  type AgentSkillRegistry,
} from "./agentSkills";

export const editToolInputSchema = z.object({
  path: z.string().min(1),
  oldText: z.string().min(1),
  newText: z.string(),
});

export const createToolInputSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
});

export const createDirectoryToolInputSchema = z.object({
  path: z.string().min(1),
});

export const updatePlanToolInputSchema = z
  .object({
    items: z.array(planItemSchema).min(1),
  })
  .refine(
    (plan) => plan.items.filter((item) => item.status === "in_progress").length <= 1,
    "Only one plan item can be in_progress",
  );

export const spawnSubAgentToolInputSchema = z.object({
  profileId: z.enum(["read-only-sub-agent", "workspace-search-sub-agent"]),
  prompt: z.string().min(1).max(4000),
  purpose: z.string().min(1).max(500),
});

export const useSkillToolInputSchema = z.object({
  skillId: z.string().min(1),
});

export type EditToolInput = z.infer<typeof editToolInputSchema>;
export type CreateToolInput = z.infer<typeof createToolInputSchema>;
export type CreateDirectoryToolInput = z.infer<typeof createDirectoryToolInputSchema>;
export type UpdatePlanToolInput = z.infer<typeof updatePlanToolInputSchema>;
export type UpdatePlanToolOutput = { items: PlanItem[] };
export type SpawnSubAgentToolInput = z.infer<typeof spawnSubAgentToolInputSchema>;
export type UseSkillToolInput = z.infer<typeof useSkillToolInputSchema>;
export type ListSkillsToolOutput = { skills: AgentSkillMetadata[] };
export type UseSkillToolOutput = {
  displayName: string;
  skillId: string;
  status: "activated";
};
export type SpawnSubAgentToolOutput =
  | { profileId: string; status: "completed"; summary: string }
  | { message: string; profileId: string; status: "error" };

export type AgentToolServices = {
  createDirectoryProposal?: (input: CreateDirectoryProposalInput) => Promise<EditProposal> | EditProposal;
  createEditProposal?: (input: CreateEditProposalInput) => Promise<EditProposal> | EditProposal;
  createFileProposal?: (input: CreateFileProposalInput) => Promise<EditProposal> | EditProposal;
  readWorkspaceFile?: (input: ReadToolInput) => Promise<ReadToolOutput>;
  workspaceSearchStore?: WorkspaceSearchStore;
  spawnSubAgent?: (
    input: SpawnSubAgentToolInput,
  ) => Promise<SpawnSubAgentToolOutput> | SpawnSubAgentToolOutput;
};

type ResolvedAgentToolServices = Required<Omit<AgentToolServices, "spawnSubAgent">> &
  Pick<AgentToolServices, "spawnSubAgent">;

export type AgentToolPluginContext = ResolvedAgentToolServices & {
  workspaceRoot: string;
};

export type AgentToolPlugin = {
  createTools: (context: AgentToolPluginContext) => ToolSet;
  displayName: string;
  id: string;
  kind: "agent-tool";
};

export type CreateAgentToolsOptions = AgentToolServices & {
  activeSkillIds?: Set<string>;
  plugins?: AgentToolPlugin[];
  skillPlugins?: AgentSkillPlugin[];
  skillRegistry?: AgentSkillRegistry;
  workspaceRoot: string;
};

export function createInMemoryEditProposal(input: CreateEditProposalInput): EditProposal {
  const parsedInput = editToolInputSchema.parse(input);
  if (parsedInput.path.split(/[\\/]+/).some((segment) => segment.startsWith("."))) {
    throw new Error("Hidden path segments are not allowed");
  }
  const createdAt = new Date().toISOString();

  return editProposalSchema.parse({
    createdAt,
    diff: [
      `--- ${parsedInput.path}`,
      `+++ ${parsedInput.path}`,
      "@@",
      `-${parsedInput.oldText}`,
      `+${parsedInput.newText}`,
    ].join("\n"),
    id: "in-memory-edit-proposal",
    newText: parsedInput.newText,
    oldText: parsedInput.oldText,
    path: parsedInput.path,
    status: "pending",
    title: `Edit ${parsedInput.path}`,
    updatedAt: createdAt,
  });
}

function resolveAgentToolServices(options: AgentToolServices): ResolvedAgentToolServices {
  return {
    createDirectoryProposal: options.createDirectoryProposal ?? createDirectoryProposalForWorkspace,
    createEditProposal: options.createEditProposal ?? createEditProposalForWorkspace,
    createFileProposal: options.createFileProposal ?? createFileProposalForWorkspace,
    readWorkspaceFile: options.readWorkspaceFile ?? readWorkspaceFile,
    workspaceSearchStore: options.workspaceSearchStore ?? localWorkspaceSearchStore,
    spawnSubAgent: options.spawnSubAgent,
  };
}

export function createCoreAgentTools(options: {
  activeSkillIds?: Set<string>;
  skillRegistry: AgentSkillRegistry;
  services: ResolvedAgentToolServices;
  workspaceRoot: string;
}): ToolSet {
  let workspaceSearchContext: ReturnType<WorkspaceSearchStore["createContext"]> | undefined;
  const getWorkspaceSearchContext = (): ReturnType<WorkspaceSearchStore["createContext"]> => {
    if (!workspaceSearchContext) {
      workspaceSearchContext = options.services.workspaceSearchStore.createContext(
        options.workspaceRoot,
      );
    }
    return workspaceSearchContext!;
  };

  return {
    Read: tool({
      description: "Read a text file from the active local workspace.",
      inputSchema: readToolInputSchema.omit({ workspaceRoot: true }),
      execute: (input) =>
        options.services.readWorkspaceFile({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
    Glob: tool({
      description: "Find workspace files by glob pattern.",
      inputSchema: globToolInputSchema.omit({ workspaceRoot: true }),
      execute: async (input) =>
        options.services.workspaceSearchStore.glob(await getWorkspaceSearchContext(), input),
    }),
    Grep: tool({
      description: "Search exact text in workspace files.",
      inputSchema: grepToolInputSchema.omit({ workspaceRoot: true }),
      execute: async (input) =>
        options.services.workspaceSearchStore.grep(await getWorkspaceSearchContext(), input),
    }),
    Search: tool({
      description: "Search the local workspace for files and snippets relevant to a natural-language query.",
      inputSchema: searchToolInputSchema.omit({ workspaceRoot: true }),
      execute: async (input) =>
        options.services.workspaceSearchStore.search(await getWorkspaceSearchContext(), input),
    }),
    ListSkills: tool({
      description:
        "List trusted agent skills that can add focused instructions for the current run. Returns metadata only, not full skill instructions.",
      inputSchema: z.object({}),
      execute: (): ListSkillsToolOutput => ({
        skills: options.skillRegistry.listMetadata(),
      }),
    }),
    UseSkill: tool({
      description:
        "Activate one trusted agent skill for the current run. This only affects future system prompt instructions and does not grant tools or write files.",
      inputSchema: useSkillToolInputSchema,
      execute: async (input): Promise<UseSkillToolOutput> => {
        const parsedInput = useSkillToolInputSchema.parse(input);
        const skill = options.skillRegistry.getSkill(parsedInput.skillId);
        if (!skill) {
          throw new Error(`Unknown skill: ${parsedInput.skillId}`);
        }

        options.activeSkillIds?.add(skill.id);
        return {
          displayName: skill.displayName,
          skillId: skill.id,
          status: "activated",
        };
      },
    }),
    Edit: tool({
      description:
        "Create a pending edit proposal for a single exact text replacement. This does not write files.",
      inputSchema: editToolInputSchema,
      execute: (input) =>
        options.services.createEditProposal({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
    Create: tool({
      description:
        "Create a pending proposal for a new text file. This does not write files until the user applies it.",
      inputSchema: createToolInputSchema,
      execute: (input) =>
        options.services.createFileProposal({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
    CreateDirectory: tool({
      description:
        "Create a pending proposal for a new directory. This does not create the directory until the user applies it.",
      inputSchema: createDirectoryToolInputSchema,
      execute: (input) =>
        options.services.createDirectoryProposal({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
    UpdatePlan: tool({
      description:
        "Update the short-lived plan shown in the chat for the current response only. This only changes display state and never reads, writes, edits, applies, or rejects files.",
      inputSchema: updatePlanToolInputSchema,
      execute: (input): UpdatePlanToolOutput => updatePlanToolInputSchema.parse(input),
    }),
    ...(options.services.spawnSubAgent
      ? {
          SpawnSubAgent: tool({
            description:
              "Delegate a bounded read-only investigation to a sub-agent and return its summarized result. Sub-agents cannot spawn other sub-agents.",
            inputSchema: spawnSubAgentToolInputSchema,
            execute: (input) => {
              if (!options.services.spawnSubAgent) {
                throw new Error("SpawnSubAgent is not available in this agent context");
              }
              return options.services.spawnSubAgent(input);
            },
          }),
        }
      : {}),
  };
}

export function composeAgentTools(options: {
  coreTools: ToolSet;
  plugins?: AgentToolPlugin[];
  pluginContext: AgentToolPluginContext;
}): ToolSet {
  const tools: ToolSet = { ...options.coreTools };
  const coreToolNames = new Set(Object.keys(options.coreTools));

  for (const plugin of options.plugins ?? []) {
    const pluginTools = plugin.createTools(options.pluginContext);
    for (const [toolName, pluginTool] of Object.entries(pluginTools)) {
      if (coreToolNames.has(toolName)) {
        throw new Error(
          `AgentToolPlugin "${plugin.id}" cannot register tool "${toolName}" because it collides with a core tool.`,
        );
      }
      if (Object.prototype.hasOwnProperty.call(tools, toolName)) {
        throw new Error(
          `AgentToolPlugin "${plugin.id}" cannot register duplicate tool "${toolName}".`,
        );
      }
      tools[toolName] = pluginTool;
    }
  }

  return tools;
}

export function createAgentTools(options: CreateAgentToolsOptions): ToolSet {
  const services = resolveAgentToolServices(options);
  const skillRegistry =
    options.skillRegistry ??
    createAgentSkillRegistry({
      plugins: options.skillPlugins,
      workspaceRoot: options.workspaceRoot,
    });
  const pluginContext: AgentToolPluginContext = {
    ...services,
    workspaceRoot: options.workspaceRoot,
  };
  const coreTools = createCoreAgentTools({
    activeSkillIds: options.activeSkillIds,
    skillRegistry,
    services,
    workspaceRoot: options.workspaceRoot,
  });

  return composeAgentTools({
    coreTools,
    pluginContext,
    plugins: options.plugins,
  });
}
