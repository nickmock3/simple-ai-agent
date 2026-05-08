import { createHash } from "node:crypto";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import {
  globWorkspace,
  globToolInputSchema,
  grepToolInputSchema,
  grepWorkspace,
  readToolInputSchema,
  readWorkspaceFile,
  searchToolInputSchema,
  searchWorkspace,
  type GlobToolInput,
  type GlobToolOutput,
  type GrepToolInput,
  type GrepToolOutput,
  type ReadToolInput,
  type ReadToolOutput,
  type SearchToolInput,
  type SearchToolOutput,
} from "../ai-tools/ripgrepTools";

export const editToolInputSchema = z.object({
  path: z.string().min(1),
  oldText: z.string().min(1),
  newText: z.string(),
});

export const editProposalSchema = z.object({
  diff: z.string(),
  id: z.string(),
  newText: z.string(),
  oldText: z.string(),
  path: z.string(),
  status: z.literal("pending"),
  title: z.string(),
});

export type EditToolInput = z.infer<typeof editToolInputSchema>;
export type EditProposal = z.infer<typeof editProposalSchema>;

type CreateEditProposalInput = EditToolInput & {
  workspaceRoot: string;
};

type AgentToolServices = {
  createEditProposal?: (input: CreateEditProposalInput) => Promise<EditProposal> | EditProposal;
  globWorkspace?: (input: GlobToolInput) => Promise<GlobToolOutput>;
  grepWorkspace?: (input: GrepToolInput) => Promise<GrepToolOutput>;
  readWorkspaceFile?: (input: ReadToolInput) => Promise<ReadToolOutput>;
  searchWorkspace?: (input: SearchToolInput) => Promise<SearchToolOutput>;
};

export type CreateAgentToolsOptions = AgentToolServices & {
  workspaceRoot: string;
};

function hasHiddenPathSegment(path: string): boolean {
  return path.split(/[\\/]+/).some((segment) => segment.startsWith("."));
}

function createDiff(path: string, oldText: string, newText: string): string {
  return [`--- ${path}`, `+++ ${path}`, "@@", `-${oldText}`, `+${newText}`].join("\n");
}

function createProposalId(input: CreateEditProposalInput): string {
  return createHash("sha256")
    .update(`${input.workspaceRoot}\0${input.path}\0${input.oldText}\0${input.newText}`)
    .digest("hex")
    .slice(0, 24);
}

export function createInMemoryEditProposal(input: CreateEditProposalInput): EditProposal {
  const parsedInput = editToolInputSchema.parse(input);

  if (hasHiddenPathSegment(parsedInput.path)) {
    throw new Error("Edit proposals cannot target paths with hidden path segments");
  }

  return editProposalSchema.parse({
    diff: createDiff(parsedInput.path, parsedInput.oldText, parsedInput.newText),
    id: createProposalId(input),
    newText: parsedInput.newText,
    oldText: parsedInput.oldText,
    path: parsedInput.path,
    status: "pending",
    title: `Edit ${parsedInput.path}`,
  });
}

export function createAgentTools(options: CreateAgentToolsOptions): ToolSet {
  const services = {
    createEditProposal: options.createEditProposal ?? createInMemoryEditProposal,
    globWorkspace: options.globWorkspace ?? globWorkspace,
    grepWorkspace: options.grepWorkspace ?? grepWorkspace,
    readWorkspaceFile: options.readWorkspaceFile ?? readWorkspaceFile,
    searchWorkspace: options.searchWorkspace ?? searchWorkspace,
  };

  return {
    Read: tool({
      description: "Read a text file from the active local workspace.",
      inputSchema: readToolInputSchema.omit({ workspaceRoot: true }),
      execute: (input) => services.readWorkspaceFile({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
    Glob: tool({
      description: "Find workspace files by glob pattern using local ripgrep-backed services.",
      inputSchema: globToolInputSchema.omit({ workspaceRoot: true }),
      execute: (input) => services.globWorkspace({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
    Grep: tool({
      description: "Search exact text in workspace files using local ripgrep-backed services.",
      inputSchema: grepToolInputSchema.omit({ workspaceRoot: true }),
      execute: (input) => services.grepWorkspace({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
    Search: tool({
      description: "Search the local workspace for files and snippets relevant to a natural-language query.",
      inputSchema: searchToolInputSchema.omit({ workspaceRoot: true }),
      execute: (input) => services.searchWorkspace({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
    Edit: tool({
      description:
        "Create a pending edit proposal for a single exact text replacement. This does not write files.",
      inputSchema: editToolInputSchema,
      execute: (input) => services.createEditProposal({ ...input, workspaceRoot: options.workspaceRoot }),
    }),
  };
}
