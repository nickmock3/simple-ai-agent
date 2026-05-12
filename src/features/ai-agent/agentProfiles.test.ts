import { describe, expect, it } from "vitest";
import {
  getSubAgentProfile,
  mainAgentProfile,
  readOnlySubAgentProfile,
  searchSubAgentProfile,
} from "./agentProfiles";

describe("agent profiles", () => {
  it("uses DeepSeek V4 Pro as the default main LLM", () => {
    expect(mainAgentProfile.model).toBe("deepseek-v4-pro");
    expect(mainAgentProfile.activeTools).toEqual([
      "Read",
      "Glob",
      "Grep",
      "Search",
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
    expect(searchSubAgentProfile.systemPrompt).toContain("workspace search sub-agent");
    expect(searchSubAgentProfile.systemPrompt).toContain("Evidence");
    expect(searchSubAgentProfile.systemPrompt).toContain("Summary");
    expect(searchSubAgentProfile.systemPrompt).toContain("Next files to read");
    expect(searchSubAgentProfile.systemPrompt).toContain("Grep and Search return at most 10 results");
    expect(searchSubAgentProfile.systemPrompt).toContain("Read returns at most 2000 lines");
    expect(searchSubAgentProfile.systemPrompt).toContain("Do not create edit proposals");
    expect(getSubAgentProfile("workspace-search-sub-agent")).toBe(searchSubAgentProfile);
  });
});
