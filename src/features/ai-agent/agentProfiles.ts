import { stepCountIs, type StopCondition } from "ai";

export type CoreAgentToolName =
  | "Read"
  | "Edit"
  | "Create"
  | "CreateDirectory"
  | "Glob"
  | "Grep"
  | "Search"
  | "UpdatePlan";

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

export const mainAgentProfile: AgentProfile = {
  activeTools: ["Read", "Glob", "Grep", "Search", "Edit", "Create", "CreateDirectory", "UpdatePlan"],
  id: "main-agent",
  maxOutputTokens: 4096,
  model: "deepseek-v4-pro",
  name: "Main Agent",
  stopWhen: stepCountIs(8),
  systemPrompt: [
    "You are an AI assistant for a local workspace text editor.",
    "Use tools to inspect files before answering implementation questions.",
    "Create edit, new-file, or new-directory proposals when changes are needed, but never claim that files were written.",
    "Use UpdatePlan to show a short session-only plan when the work has multiple steps; keep at most one item in progress.",
    "Keep paths relative to the local workspace and avoid accessing files outside it.",
  ].join("\n"),
};
