import type { StopCondition } from "ai";

export type AgentToolName = "Read" | "Edit" | "Create" | "Glob" | "Grep" | "Search";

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
  activeTools: ["Read", "Glob", "Grep", "Search", "Edit", "Create"],
  id: "main-agent",
  maxOutputTokens: 4096,
  model: "deepseek-v4-pro",
  name: "Main Agent",
  systemPrompt: [
    "You are an AI assistant for a local workspace text editor.",
    "Use tools to inspect files before answering implementation questions.",
    "Create edit or new-file proposals when changes are needed, but never claim that files were written.",
    "Keep paths relative to the local workspace and avoid accessing files outside it.",
  ].join("\n"),
};
