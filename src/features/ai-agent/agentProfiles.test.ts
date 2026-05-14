import { describe, expect, it } from "vitest";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import {
  agentProfileConfig,
  getAgentProfile,
  getSubAgentProfile,
  listSubAgentProfiles,
  mainAgentProfile,
  readOnlySubAgentProfile,
  searchSubAgentProfile,
  selectProfileTools,
} from "./agentProfiles";

describe("agent profiles", () => {
  it("exposes all built-in profiles through one configuration boundary", () => {
    expect(agentProfileConfig.defaultProfileId).toBe("main-agent");
    expect(agentProfileConfig.subAgentProfileIds).toEqual([
      "read-only-sub-agent",
      "workspace-search-sub-agent",
    ]);
    expect(getAgentProfile("main-agent")).toBe(mainAgentProfile);
    expect(getAgentProfile("read-only-sub-agent")).toBe(readOnlySubAgentProfile);
    expect(listSubAgentProfiles()).toEqual([readOnlySubAgentProfile, searchSubAgentProfile]);
  });

  it("uses DeepSeek V4 Pro as the default main LLM", () => {
    expect(mainAgentProfile.model).toBe("deepseek-v4-pro");
    expect(mainAgentProfile.activeTools).toEqual([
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
    ]);
    expect(mainAgentProfile.systemPrompt).toContain("local workspace");
  });

  it("defines a read-only sub-agent profile that cannot spawn nested sub-agents", () => {
    expect(readOnlySubAgentProfile.activeTools).toEqual(["Read", "Glob", "Grep", "Search"]);
    expect(readOnlySubAgentProfile.activeTools).not.toContain("SpawnSubAgent");
    expect(readOnlySubAgentProfile.activeTools).not.toContain("ListSkills");
    expect(readOnlySubAgentProfile.activeTools).not.toContain("UseSkill");
    expect(readOnlySubAgentProfile.activeTools).not.toContain("Edit");
    expect(getSubAgentProfile("read-only-sub-agent")).toBe(readOnlySubAgentProfile);
    expect(getSubAgentProfile("missing")).toBeNull();
  });

  it("defines a workspace search sub-agent profile with only read and search tools", () => {
    expect(searchSubAgentProfile.activeTools).toEqual(["Read", "Glob", "Grep", "Search"]);
    expect(searchSubAgentProfile.activeTools).not.toContain("Edit");
    expect(searchSubAgentProfile.activeTools).not.toContain("Create");
    expect(searchSubAgentProfile.activeTools).not.toContain("CreateDirectory");
    expect(searchSubAgentProfile.activeTools).not.toContain("UpdatePlan");
    expect(searchSubAgentProfile.activeTools).not.toContain("SpawnSubAgent");
    expect(searchSubAgentProfile.activeTools).not.toContain("ListSkills");
    expect(searchSubAgentProfile.activeTools).not.toContain("UseSkill");
    expect(searchSubAgentProfile.systemPrompt).toContain("workspace search sub-agent");
    expect(searchSubAgentProfile.systemPrompt).toContain("Evidence");
    expect(searchSubAgentProfile.systemPrompt).toContain("Summary");
    expect(searchSubAgentProfile.systemPrompt).toContain("Next files to read");
    expect(searchSubAgentProfile.systemPrompt).toContain("Grep and Search return at most 10 results");
    expect(searchSubAgentProfile.systemPrompt).toContain("Read returns at most 2000 lines");
    expect(searchSubAgentProfile.systemPrompt).toContain("Do not create edit proposals");
    expect(getSubAgentProfile("workspace-search-sub-agent")).toBe(searchSubAgentProfile);
  });

  it("selects only profile-allowed tools from the available tool set", () => {
    const tools: ToolSet = {
      Edit: tool({
        description: "Create an edit proposal.",
        inputSchema: z.object({}),
        execute: () => ({}),
      }),
      Grep: tool({
        description: "Search text.",
        inputSchema: z.object({}),
        execute: () => ({}),
      }),
      Read: tool({
        description: "Read a file.",
        inputSchema: z.object({}),
        execute: () => ({}),
      }),
    };

    expect(
      selectProfileTools(
        {
          ...readOnlySubAgentProfile,
          activeTools: ["Read", "Grep"],
        },
        tools,
      ),
    ).toEqual({
      Grep: tools.Grep,
      Read: tools.Read,
    });
  });

  it("rejects unknown active tools instead of silently ignoring them", () => {
    expect(() =>
      selectProfileTools(
        {
          ...mainAgentProfile,
          activeTools: ["Read", "MissingTool"],
        },
        {
          Read: tool({
            description: "Read a file.",
            inputSchema: z.object({}),
            execute: () => ({}),
          }),
        },
      ),
    ).toThrow('Agent profile "main-agent" references unknown tools: MissingTool');
  });
});
