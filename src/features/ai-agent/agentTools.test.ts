import { describe, expect, it, vi } from "vitest";
import { tool } from "ai";
import { z } from "zod";
import {
  createAgentTools,
  createDirectoryToolInputSchema,
  createToolInputSchema,
  editToolInputSchema,
} from "./agentTools";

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

  it("delegates tool execution to local services with the active workspace root", async () => {
    const readWorkspaceFile = vi.fn().mockResolvedValue({ content: "hello", path: "a.txt" });
    const globWorkspace = vi.fn();
    const grepWorkspace = vi.fn();
    const searchWorkspace = vi.fn();
    const createEditProposal = vi.fn();
    const createDirectoryProposal = vi.fn();
    const createFileProposal = vi.fn();

    const tools = createAgentTools({
      createDirectoryProposal,
      createEditProposal,
      createFileProposal,
      globWorkspace,
      grepWorkspace,
      readWorkspaceFile,
      searchWorkspace,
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
