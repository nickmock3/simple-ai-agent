import { z } from "zod";

export const agentSkillSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string().min(1),
  instruction: z.string().min(1),
  triggerHints: z.array(z.string().min(1)).optional(),
  requiredTools: z.array(z.string().min(1)).optional(),
});

export type AgentSkill = z.infer<typeof agentSkillSchema>;

export const agentSkillMetadataSchema = agentSkillSchema.omit({
  instruction: true,
  requiredTools: true,
});

export type AgentSkillMetadata = z.infer<typeof agentSkillMetadataSchema>;

export const builtInAgentSkills = [
  {
    id: "focused-implementation",
    displayName: "Focused implementation",
    description:
      "Use for small implementation tasks where the agent should inspect context, make scoped changes, and verify behavior.",
    instruction: [
      "Focused implementation skill:",
      "Keep changes scoped to the requested task and existing ownership boundaries.",
      "Inspect the relevant code and tests before editing.",
      "Prefer minimal, test-backed changes over broad refactors.",
      "Do not expand tool permissions, bypass workspace validation, or apply edits without user approval.",
    ].join("\n"),
    triggerHints: ["implementation", "bug fix", "test-backed change"],
    requiredTools: ["Read", "Grep", "Search", "Edit"],
  },
] as const satisfies AgentSkill[];

const builtInAgentSkillsById = new Map<string, AgentSkill>(
  builtInAgentSkills.map((skill) => [skill.id, skill]),
);

export function listAgentSkillMetadata(): AgentSkillMetadata[] {
  return builtInAgentSkills.map((skill) =>
    agentSkillMetadataSchema.parse({
      description: skill.description,
      displayName: skill.displayName,
      id: skill.id,
      triggerHints: skill.triggerHints,
    }),
  );
}

export function getAgentSkill(skillId: string): AgentSkill | null {
  return builtInAgentSkillsById.get(skillId) ?? null;
}
