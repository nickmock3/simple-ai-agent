import { describe, expect, it } from "vitest";
import { mainAgentProfile } from "./agentProfiles";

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
    ]);
    expect(mainAgentProfile.systemPrompt).toContain("local workspace");
  });
});
