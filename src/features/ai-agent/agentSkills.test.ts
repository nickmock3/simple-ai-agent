import { describe, expect, it } from "vitest";
import {
  agentSkillMetadataSchema,
  builtInAgentSkills,
  getAgentSkill,
  listAgentSkillMetadata,
} from "./agentSkills";

describe("agent skills", () => {
  it("exposes built-in skill metadata without full instructions", () => {
    expect(builtInAgentSkills.length).toBeGreaterThan(0);

    const metadata = listAgentSkillMetadata();

    expect(metadata[0]).toEqual(
      expect.objectContaining({
        description: expect.any(String),
        displayName: expect.any(String),
        id: expect.any(String),
      }),
    );
    expect(metadata[0]).not.toHaveProperty("instruction");
    expect(() => agentSkillMetadataSchema.parse(metadata[0])).not.toThrow();
  });

  it("resolves only known built-in skills", () => {
    const firstSkill = builtInAgentSkills[0];

    expect(getAgentSkill(firstSkill.id)).toBe(firstSkill);
    expect(getAgentSkill("missing-skill")).toBeNull();
  });
});
