import { describe, expect, it, vi } from "vitest";
import { tool } from "ai";
import { z } from "zod";
import {
  createAgentTools,
  createDirectoryToolInputSchema,
  createToolInputSchema,
  editToolInputSchema,
  spawnSubAgentToolInputSchema,
  useSkillToolInputSchema,
  updatePlanToolInputSchema,
} from "./agentTools";
import { builtInAgentSkills } from "./agentSkills";

describe("AI SDK agent tools", () => {
  it("validates Edit input with Zod but only creates an edit proposal", () => {
    expect(() =>
      editToolInputSchema.parse({ newText: "new", oldText: "old", path: "" }),
    ).toThrow();
  });

  it("validates Create input with Zod", () => {
    expect(() => createToolInputSchema.parse({ content: "hello", path: "" })).toThrow();
  });

  it("validates CreateDirectory input with Zod", () => {
    expect(() => createDirectoryToolInputSchema.parse({ path: "" })).toThrow();
  });

  it("validates UpdatePlan input and rejects multiple in-progress items", () => {
    expect(
      updatePlanToolInputSchema.parse({
        items: [
          { id: "inspect", status: "in_progress", title: "調査する" },
          { detail: "あとで確認", id: "edit", status: "pending", title: "編集案を作る" },
        ],
      }),
    ).toMatchObject({
      items: [
        { id: "inspect", status: "in_progress", title: "調査する" },
        { detail: "あとで確認", id: "edit", status: "pending", title: "編集案を作る" },
      ],
    });

    expect(() =>
      updatePlanToolInputSchema.parse({
        items: [
          { id: "inspect", status: "in_progress", title: "調査する" },
          { id: "edit", status: "in_progress", title: "編集案を作る" },
        ],
      }),
    ).toThrow(/in_progress/);
  });

  it("validates SpawnSubAgent input with Zod", () => {
    expect(
      spawnSubAgentToolInputSchema.parse({
        profileId: "read-only-sub-agent",
        prompt: "Find relevant files.",
        purpose: "Investigate current workspace state",
      }),
    ).toEqual({
      profileId: "read-only-sub-agent",
      prompt: "Find relevant files.",
      purpose: "Investigate current workspace state",
    });
    expect(
      spawnSubAgentToolInputSchema.parse({
        profileId: "workspace-search-sub-agent",
        prompt: "Find references to path validation.",
        purpose: "Search for path validation code",
      }),
    ).toEqual({
      profileId: "workspace-search-sub-agent",
      prompt: "Find references to path validation.",
      purpose: "Search for path validation code",
    });

    expect(() =>
      spawnSubAgentToolInputSchema.parse({
        profileId: "read-only-sub-agent",
        prompt: "",
        purpose: "Investigate",
      }),
    ).toThrow();
    expect(() =>
      spawnSubAgentToolInputSchema.parse({
        profileId: "unknown",
        prompt: "Find relevant files.",
        purpose: "Investigate",
      }),
    ).toThrow();
  });

  it("validates UseSkill input with Zod", () => {
    expect(
      useSkillToolInputSchema.parse({
        skillId: builtInAgentSkills[0].id,
      }),
    ).toEqual({
      skillId: builtInAgentSkills[0].id,
    });

    expect(() => useSkillToolInputSchema.parse({ skillId: "" })).toThrow();
  });

  it("lists skill metadata without instructions and activates only existing built-in skills", async () => {
    const activeSkillIds = new Set<string>();
    const tools = createAgentTools({
      activeSkillIds,
      workspaceRoot: "/tmp/workspace",
    });

    await expect(Promise.resolve(tools.ListSkills.execute?.({}, {} as never))).resolves.toEqual({
      skills: expect.arrayContaining([
        expect.objectContaining({
          description: builtInAgentSkills[0].description,
          displayName: builtInAgentSkills[0].displayName,
          id: builtInAgentSkills[0].id,
        }),
      ]),
    });
    const listOutput = await Promise.resolve(tools.ListSkills.execute?.({}, {} as never));
    expect(JSON.stringify(listOutput)).not.toContain(builtInAgentSkills[0].instruction);

    await expect(
      Promise.resolve(
        tools.UseSkill.execute?.({ skillId: builtInAgentSkills[0].id }, {} as never),
      ),
    ).resolves.toEqual({
      displayName: builtInAgentSkills[0].displayName,
      skillId: builtInAgentSkills[0].id,
      status: "activated",
    });
    expect([...activeSkillIds]).toEqual([builtInAgentSkills[0].id]);

    await expect(
      Promise.resolve(tools.UseSkill.execute?.({ skillId: "missing-skill" }, {} as never)),
    ).rejects.toThrow(/Unknown skill/);
  });

  it("lists and activates plugin skills through the same skill registry", async () => {
    const activeSkillIds = new Set<string>();
    const tools = createAgentTools({
      activeSkillIds,
      skillPlugins: [
        {
          createSkills: () => [
            {
              id: "project-review",
              displayName: "Project review",
              description: "Use project review conventions.",
              instruction: "Project review private instructions.",
              requiredTools: ["Read"],
            },
          ],
          displayName: "Project skills",
          id: "project",
          kind: "agent-skill",
        },
      ],
      workspaceRoot: "/tmp/workspace",
    });

    const listOutput = await Promise.resolve(tools.ListSkills.execute?.({}, {} as never));
    expect(listOutput).toEqual({
      skills: expect.arrayContaining([
        expect.objectContaining({
          description: "Use project review conventions.",
          displayName: "Project review",
          id: "project-review",
        }),
      ]),
    });
    expect(JSON.stringify(listOutput)).not.toContain("Project review private instructions.");

    await expect(
      Promise.resolve(tools.UseSkill.execute?.({ skillId: "project-review" }, {} as never)),
    ).resolves.toEqual({
      displayName: "Project review",
      skillId: "project-review",
      status: "activated",
    });
    expect([...activeSkillIds]).toEqual(["project-review"]);
  });

  it("delegates tool execution to local services with the active workspace root", async () => {
    const readWorkspaceFile = vi.fn().mockResolvedValue({ content: "hello", path: "a.txt" });
    const workspaceSearchStore = {
      createContext: vi.fn().mockResolvedValue({ workspaceRoot: "/tmp/workspace" }),
      glob: vi.fn().mockResolvedValue({ limit: 10, matches: ["a.txt"], truncated: false }),
      grep: vi.fn().mockResolvedValue({ limit: 10, matches: [], truncated: false }),
      search: vi.fn().mockResolvedValue({
        limit: 10,
        queryTerms: ["hello"],
        results: [],
        truncated: false,
      }),
    };
    const createEditProposal = vi.fn();
    const createDirectoryProposal = vi.fn();
    const createFileProposal = vi.fn();
    const spawnSubAgent = vi.fn().mockResolvedValue({
      profileId: "read-only-sub-agent",
      status: "completed",
      summary: "found",
    });

    const tools = createAgentTools({
      createDirectoryProposal,
      createEditProposal,
      createFileProposal,
      readWorkspaceFile,
      spawnSubAgent,
      workspaceSearchStore,
      workspaceRoot: "/tmp/workspace",
    });

    await expect(tools.Read.execute?.({ path: "a.txt" }, {} as never)).resolves.toMatchObject({
      content: "hello",
      path: "a.txt",
    });
    expect(readWorkspaceFile).toHaveBeenCalledWith({
      path: "a.txt",
      workspaceRoot: "/tmp/workspace",
    });

    await tools.Glob.execute?.({ pattern: "*.txt" }, {} as never);
    await tools.Grep.execute?.({ query: "hello" }, {} as never);
    await tools.Search.execute?.({ query: "hello world" }, {} as never);
    expect(workspaceSearchStore.createContext).toHaveBeenCalledWith("/tmp/workspace");
    expect(workspaceSearchStore.glob).toHaveBeenCalledWith(
      { workspaceRoot: "/tmp/workspace" },
      { pattern: "*.txt" },
    );
    expect(workspaceSearchStore.grep).toHaveBeenCalledWith(
      { workspaceRoot: "/tmp/workspace" },
      { query: "hello" },
    );
    expect(workspaceSearchStore.search).toHaveBeenCalledWith(
      { workspaceRoot: "/tmp/workspace" },
      { query: "hello world" },
    );

    await tools.Create.execute?.({ content: "new", path: "new.txt" }, {} as never);
    expect(createFileProposal).toHaveBeenCalledWith({
      content: "new",
      path: "new.txt",
      workspaceRoot: "/tmp/workspace",
    });

    await tools.CreateDirectory.execute?.({ path: "docs" }, {} as never);
    expect(createDirectoryProposal).toHaveBeenCalledWith({
      path: "docs",
      workspaceRoot: "/tmp/workspace",
    });

    await expect(
      Promise.resolve(
        tools.UpdatePlan.execute?.(
          {
            items: [{ id: "inspect", status: "completed", title: "調査する" }],
          },
          {} as never,
        ),
      ),
    ).resolves.toEqual({
      items: [{ id: "inspect", status: "completed", title: "調査する" }],
    });

    await expect(
      Promise.resolve(
        tools.SpawnSubAgent.execute?.(
          {
            profileId: "read-only-sub-agent",
            prompt: "Find docs",
            purpose: "Locate docs",
          },
          {} as never,
        ),
      ),
    ).resolves.toEqual({
      profileId: "read-only-sub-agent",
      status: "completed",
      summary: "found",
    });
    expect(spawnSubAgent).toHaveBeenCalledWith({
      profileId: "read-only-sub-agent",
      prompt: "Find docs",
      purpose: "Locate docs",
    });
  });

  it("merges tools returned by AgentToolPlugin with the core tools", async () => {
    const tools = createAgentTools({
      plugins: [
        {
          createTools: (context) => ({
            EchoWorkspace: tool({
              description: "Return the active workspace root.",
              inputSchema: z.object({}),
              execute: () => ({ workspaceRoot: context.workspaceRoot }),
            }),
          }),
          displayName: "Echo workspace",
          id: "echo-workspace",
          kind: "agent-tool",
        },
      ],
      workspaceRoot: "/tmp/workspace",
    });

    expect(tools.Read).toBeDefined();
    expect(tools.EchoWorkspace).toBeDefined();
    await expect(Promise.resolve(tools.EchoWorkspace.execute?.({}, {} as never))).resolves.toEqual({
      workspaceRoot: "/tmp/workspace",
    });
  });

  it("rejects plugin tools that collide with core tool names", () => {
    expect(() =>
      createAgentTools({
        plugins: [
          {
            createTools: () => ({
              Read: tool({
                description: "Colliding tool.",
                inputSchema: z.object({}),
                execute: () => ({}),
              }),
            }),
            displayName: "Collision",
            id: "collision",
            kind: "agent-tool",
          },
        ],
        workspaceRoot: "/tmp/workspace",
      }),
    ).toThrow(/Read/);
  });

  it("rejects duplicate tool names across plugins", () => {
    expect(() =>
      createAgentTools({
        plugins: [
          {
            createTools: () => ({
              EchoWorkspace: tool({
                description: "First plugin tool.",
                inputSchema: z.object({}),
                execute: () => ({}),
              }),
            }),
            displayName: "First",
            id: "first",
            kind: "agent-tool",
          },
          {
            createTools: () => ({
              EchoWorkspace: tool({
                description: "Second plugin tool.",
                inputSchema: z.object({}),
                execute: () => ({}),
              }),
            }),
            displayName: "Second",
            id: "second",
            kind: "agent-tool",
          },
        ],
        workspaceRoot: "/tmp/workspace",
      }),
    ).toThrow(/EchoWorkspace/);
  });
});
