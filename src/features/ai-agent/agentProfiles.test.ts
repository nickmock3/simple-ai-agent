import { describe, expect, it } from "vitest";
import { getSubAgentProfile, mainAgentProfile, readOnlySubAgentProfile } from "./agentProfiles";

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
});
