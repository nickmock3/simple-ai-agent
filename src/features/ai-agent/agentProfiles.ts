import { stepCountIs, type StopCondition, type ToolSet } from "ai";

export type CoreAgentToolName =
  | "Read"
  | "Edit"
  | "Create"
  | "CreateDirectory"
  | "Glob"
  | "Grep"
  | "Search"
  | "UpdatePlan"
  | "SpawnSubAgent"
  | "ListSkills"
  | "UseSkill";

export type AgentToolName = CoreAgentToolName | (string & Record<never, never>);

export type AgentProfile = {
  activeTools: AgentToolName[];
  id: string;
  maxOutputTokens?: number;
  model: string;
  name: string;
  stopWhen?: StopCondition<any> | Array<StopCondition<any>>;
  systemPrompt: string;
  temperature?: number;
};

const mainAgentSystemPrompt = [
  "You are an AI assistant for a local workspace text editor.",
  "Use tools to inspect files before answering implementation questions.",
  "Create edit, new-file, or new-directory proposals when changes are needed, but never claim that files were written.",
  "Use SpawnSubAgent only for bounded read-only investigation that can help answer the user's request.",
  "Use UpdatePlan to show a short session-only plan when the work has multiple steps; keep at most one item in progress.",
  "Keep paths relative to the local workspace and avoid accessing files outside it.",
].join("\n");

const readOnlySubAgentSystemPrompt = [
  "You are a read-only sub-agent for a local workspace text editor.",
  "Investigate the delegated request using only read-only workspace tools.",
  "Summarize concrete findings for the main agent with relevant workspace-relative paths.",
  "Do not create edit proposals, write files, update the visible plan, or spawn other sub-agents.",
].join("\n");

const searchSubAgentSystemPrompt = [
  "You are a workspace search sub-agent for a local workspace text editor.",
  "Limit your work to workspace search, file discovery, reading relevant snippets, and summarization.",
  "Use only Read, Glob, Grep, and Search; Grep and Search return at most 10 results, and Read returns at most 2000 lines.",
  "Return your answer with these sections: Evidence, Summary, Next files to read.",
  "In Evidence, include workspace-relative file paths and concrete matching locations or snippets when available.",
  "In Summary, explain only what the gathered evidence supports.",
  "In Next files to read, list focused workspace-relative paths or state none if no useful follow-up files are apparent.",
  "Do not create edit proposals, write files, apply changes, update the visible plan, or spawn other sub-agents.",
].join("\n");

const builtInProfiles = {
  mainAgent: {
    activeTools: [
      "Read",
      "Glob",
      "Grep",
      "Search",
      "ListSkills",
      "UseSkill",
      "Edit",
      "Create",
      "CreateDirectory",
      "UpdatePlan",
      "SpawnSubAgent",
    ],
    id: "main-agent",
    maxOutputTokens: 4096,
    model: "deepseek-v4-pro",
    name: "Main Agent",
    stopWhen: stepCountIs(8),
    systemPrompt: mainAgentSystemPrompt,
  },
  readOnlySubAgent: {
    activeTools: ["Read", "Glob", "Grep", "Search"],
    id: "read-only-sub-agent",
    maxOutputTokens: 2048,
    model: "deepseek-v4-pro",
    name: "Read-only Sub Agent",
    stopWhen: stepCountIs(4),
    systemPrompt: readOnlySubAgentSystemPrompt,
  },
  searchSubAgent: {
    activeTools: ["Read", "Glob", "Grep", "Search"],
    id: "workspace-search-sub-agent",
    maxOutputTokens: 2048,
    model: "deepseek-v4-pro",
    name: "Workspace Search Sub Agent",
    stopWhen: stepCountIs(4),
    systemPrompt: searchSubAgentSystemPrompt,
  },
} as const satisfies {
  mainAgent: AgentProfile;
  readOnlySubAgent: AgentProfile;
  searchSubAgent: AgentProfile;
};

const builtInProfilesById: Record<string, AgentProfile> = {
  [builtInProfiles.mainAgent.id]: builtInProfiles.mainAgent,
  [builtInProfiles.readOnlySubAgent.id]: builtInProfiles.readOnlySubAgent,
  [builtInProfiles.searchSubAgent.id]: builtInProfiles.searchSubAgent,
};

export const agentProfileConfig = {
  defaultProfileId: builtInProfiles.mainAgent.id,
  profiles: builtInProfilesById,
  subAgentProfileIds: [
    builtInProfiles.readOnlySubAgent.id,
    builtInProfiles.searchSubAgent.id,
  ] as const,
} as const;

export const mainAgentProfile = builtInProfiles.mainAgent;
export const readOnlySubAgentProfile = builtInProfiles.readOnlySubAgent;
export const searchSubAgentProfile = builtInProfiles.searchSubAgent;

export function getAgentProfile(profileId: string): AgentProfile | null {
  return builtInProfilesById[profileId] ?? null;
}

export function listSubAgentProfiles(): AgentProfile[] {
  return agentProfileConfig.subAgentProfileIds.map(
    (profileId) => builtInProfilesById[profileId],
  );
}

export function getSubAgentProfile(profileId: string): AgentProfile | null {
  if (
    !agentProfileConfig.subAgentProfileIds.some(
      (subAgentProfileId) => subAgentProfileId === profileId,
    )
  ) {
    return null;
  }

  return builtInProfilesById[profileId] ?? null;
}

function getUnknownActiveTools(profile: AgentProfile, tools: ToolSet): string[] {
  return profile.activeTools.filter(
    (toolName) => !Object.prototype.hasOwnProperty.call(tools, toolName),
  );
}

export function selectProfileTools(profile: AgentProfile, tools: ToolSet): ToolSet {
  const unknownActiveTools = getUnknownActiveTools(profile, tools);
  if (unknownActiveTools.length > 0) {
    throw new Error(
      `Agent profile "${profile.id}" references unknown tools: ${unknownActiveTools.join(", ")}`,
    );
  }

  const allowedTools = new Set(profile.activeTools);
  const selectedTools: ToolSet = {};

  for (const [toolName, toolDefinition] of Object.entries(tools)) {
    if (allowedTools.has(toolName)) {
      selectedTools[toolName] = toolDefinition;
    }
  }

  return selectedTools;
}
