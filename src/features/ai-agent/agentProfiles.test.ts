import { describe, expect, it } from "vitest";
import { mainAgentProfile } from "./agentProfiles";

describe("agent profiles", () => {
  it("uses gpt-5.4-mini as the default main LLM", () => {
    expect(mainAgentProfile.model).toBe("gpt-5.4-mini");
    expect(mainAgentProfile.activeTools).toEqual(["Read", "Glob", "Grep", "Search", "Edit"]);
    expect(mainAgentProfile.systemPrompt).toContain("local workspace");
  });
});
