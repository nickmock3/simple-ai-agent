import { describe, expect, it, vi } from "vitest";
import { stepCountIs, tool } from "ai";
import { z } from "zod";
import { mainAgentProfile } from "./agentProfiles";
import { runAgentLoop } from "./runAgentLoop";

describe("runAgentLoop", () => {
  it("calls streamText through the shared loop and maps fullStream parts to app events", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { text: "Hello", type: "text-delta" };
        yield {
          input: { path: "README.md" },
          toolCallId: "tool-1",
          toolName: "Read",
          type: "tool-call",
        };
        yield {
          output: { content: "file text", path: "README.md" },
          toolCallId: "tool-1",
          toolName: "Read",
          type: "tool-result",
        };
        yield { finishReason: "stop", totalUsage: { totalTokens: 4 }, type: "finish" };
      })(),
    });
    const getLanguageModel = vi.fn().mockReturnValue({ modelId: "deepseek-v4-pro" });

    const events = [];
    for await (const event of runAgentLoop({
      messages: [{ content: "Read README", role: "user" }],
      modelProvider: { getLanguageModel },
      profile: mainAgentProfile,
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      events.push(event);
    }

    expect(getLanguageModel).toHaveBeenCalledWith("deepseek-v4-pro");
    expect(streamText).toHaveBeenCalledWith(
      expect.objectContaining({
        activeTools: [
          "Read",
          "Glob",
          "Grep",
          "Search",
          "Edit",
          "Create",
          "CreateDirectory",
          "UpdatePlan",
          "SpawnSubAgent",
        ],
        messages: [{ content: "Read README", role: "user" }],
        model: { modelId: "deepseek-v4-pro" },
        system: expect.stringContaining(mainAgentProfile.systemPrompt),
        tools: expect.objectContaining({
          Create: expect.any(Object),
          CreateDirectory: expect.any(Object),
          Edit: expect.any(Object),
          Glob: expect.any(Object),
          Grep: expect.any(Object),
          Read: expect.any(Object),
          Search: expect.any(Object),
          SpawnSubAgent: expect.any(Object),
          UpdatePlan: expect.any(Object),
        }),
      }),
    );
    expect(events).toEqual([
      { text: "Hello", type: "text-delta" },
      { input: { path: "README.md" }, toolCallId: "tool-1", toolName: "Read", type: "tool-call" },
      {
        output: { content: "file text", path: "README.md" },
        toolCallId: "tool-1",
        toolName: "Read",
        type: "tool-result",
      },
      { finishReason: "stop", totalUsage: { totalTokens: 4 }, type: "finish" },
    ]);
  });

  it("uses the profile stop condition so tool calls can continue into later model steps", async () => {
    const stopWhen = stepCountIs(8);
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "tool-calls", totalUsage: { totalTokens: 8 }, type: "finish" };
      })(),
    });

    for await (const _event of runAgentLoop({
      messages: [{ content: "Save a memo", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: {
        ...mainAgentProfile,
        stopWhen,
      },
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    expect(streamText).toHaveBeenCalledWith(
      expect.objectContaining({
        stopWhen,
      }),
    );
  });

  it("configures the main agent with an explicit multi-step stop condition", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });

    for await (const _event of runAgentLoop({
      messages: [{ content: "Save a memo", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: mainAgentProfile,
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    expect(streamText.mock.calls[0]?.[0]?.stopWhen).toBeDefined();
  });

  it("loads workspace AGENTS.md and appends it after fixed and profile system rules", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });
    const loadWorkspaceInstructions = vi.fn().mockResolvedValue({
      content: "Use workspace conventions.",
      hash: "hash",
      loaded: true,
      loadedAt: "2026-05-10T00:00:00.000Z",
      path: "AGENTS.md",
    });

    for await (const _event of runAgentLoop({
      loadWorkspaceInstructions,
      messages: [{ content: "Follow instructions", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: mainAgentProfile,
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    expect(loadWorkspaceInstructions).toHaveBeenCalledWith({ workspaceRoot: "/tmp/workspace" });
    const system = streamText.mock.calls[0]?.[0]?.system;
    expect(system).toContain("Never access files outside the active workspace");
    expect(system).toContain(mainAgentProfile.systemPrompt);
    expect(system).toContain("Use workspace conventions.");
    expect(system.indexOf("Never access files outside")).toBeLessThan(
      system.indexOf(mainAgentProfile.systemPrompt),
    );
    expect(system.indexOf(mainAgentProfile.systemPrompt)).toBeLessThan(
      system.indexOf("Use workspace conventions."),
    );
  });

  it("adds runtime datetime context to the system prompt before workspace AGENTS.md instructions", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });
    const loadWorkspaceInstructions = vi.fn().mockResolvedValue({
      content: "Use workspace conventions.",
      hash: "hash",
      loaded: true,
      loadedAt: "2026-05-10T00:00:00.000Z",
      path: "AGENTS.md",
    });

    for await (const _event of runAgentLoop({
      loadWorkspaceInstructions,
      messages: [{ content: "What should I write today?", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: mainAgentProfile,
      runtimeContext: {
        currentDate: "2026-05-12",
        currentDateTimeIso: "2026-05-12T08:30:00.000+09:00",
        currentDateTimeReadable: "May 12, 2026, 8:30 AM GMT+9",
        timezone: "Asia/Tokyo",
      },
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    const system = streamText.mock.calls[0]?.[0]?.system;
    expect(system).toContain("Runtime datetime context:");
    expect(system).toContain("currentDateTimeIso: 2026-05-12T08:30:00.000+09:00");
    expect(system).toContain("currentDate: 2026-05-12");
    expect(system).toContain("timezone: Asia/Tokyo");
    expect(system).toContain("currentDateTimeReadable: May 12, 2026, 8:30 AM GMT+9");
    expect(system.indexOf("Runtime datetime context:")).toBeLessThan(
      system.indexOf("Workspace AGENTS.md instructions:"),
    );
  });

  it("loads cached workspace structure context into the system prompt", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });
    const loadWorkspaceStructureContext = vi.fn().mockResolvedValue({
      directoryCount: 1,
      fileCount: 2,
      generatedAt: "2026-05-12T00:00:00.000Z",
      omittedEntryCount: 0,
      summary: "./\nsrc/\nsrc/app.ts",
      truncated: false,
      workspaceRoot: "/tmp/workspace",
    });

    for await (const _event of runAgentLoop({
      loadWorkspaceStructureContext,
      messages: [{ content: "Where is the app?", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: mainAgentProfile,
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    expect(loadWorkspaceStructureContext).toHaveBeenCalledWith({ workspaceRoot: "/tmp/workspace" });
    const system = streamText.mock.calls[0]?.[0]?.system;
    expect(system).toContain("Cached workspace structure overview:");
    expect(system).toContain("src/app.ts");
    expect(system).not.toContain("/tmp/workspace");
  });

  it("loads recent text files context into the system prompt", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });
    const loadRecentTextFilesContext = vi.fn().mockResolvedValue({
      files: [
        {
          mtime: "2026-05-12T00:00:00.000Z",
          path: "notes/today.md",
          size: 14,
        },
      ],
      generatedAt: "2026-05-12T00:01:00.000Z",
      maxFiles: 10,
      omittedFileCount: 0,
      truncated: false,
    });

    for await (const _event of runAgentLoop({
      loadRecentTextFilesContext,
      messages: [{ content: "What was I working on?", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: mainAgentProfile,
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    expect(loadRecentTextFilesContext).toHaveBeenCalledWith({ workspaceRoot: "/tmp/workspace" });
    const system = streamText.mock.calls[0]?.[0]?.system;
    expect(system).toContain("Recently modified text files:");
    expect(system).toContain("path: notes/today.md");
    expect(system).not.toContain("/tmp/workspace");
  });

  it("passes AgentToolPlugin tools through to streamText and allows plugin activeTools", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });

    for await (const _event of runAgentLoop({
      messages: [{ content: "Use plugin", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      plugins: [
        {
          createTools: () => ({
            EchoWorkspace: tool({
              description: "Return the active workspace root.",
              inputSchema: z.object({}),
              execute: () => ({}),
            }),
          }),
          displayName: "Echo workspace",
          id: "echo-workspace",
          kind: "agent-tool",
        },
      ],
      profile: {
        ...mainAgentProfile,
        activeTools: ["Read", "EchoWorkspace"],
      },
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    expect(streamText).toHaveBeenCalledWith(
      expect.objectContaining({
        activeTools: ["Read", "EchoWorkspace"],
        tools: {
          EchoWorkspace: expect.any(Object),
          Read: expect.any(Object),
        },
      }),
    );
  });

  it("excludes registered plugin tools that are not active for the profile", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });

    for await (const _event of runAgentLoop({
      messages: [{ content: "Read without plugin", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      plugins: [
        {
          createTools: () => ({
            EchoWorkspace: tool({
              description: "Return the active workspace root.",
              inputSchema: z.object({}),
              execute: () => ({}),
            }),
          }),
          displayName: "Echo workspace",
          id: "echo-workspace",
          kind: "agent-tool",
        },
      ],
      profile: {
        ...mainAgentProfile,
        activeTools: ["Read"],
      },
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    expect(streamText.mock.calls[0]?.[0]?.tools).toEqual({
      Read: expect.any(Object),
    });
    expect(streamText.mock.calls[0]?.[0]?.tools).not.toHaveProperty("EchoWorkspace");
  });

  it("only passes profile-allowed tools to streamText", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });

    for await (const _event of runAgentLoop({
      messages: [{ content: "Read files", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: {
        ...mainAgentProfile,
        activeTools: ["Read", "Grep"],
      },
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    expect(streamText.mock.calls[0]?.[0]?.tools).toEqual({
      Grep: expect.any(Object),
      Read: expect.any(Object),
    });
    expect(streamText.mock.calls[0]?.[0]?.tools).not.toHaveProperty("Edit");
    expect(streamText.mock.calls[0]?.[0]?.tools).not.toHaveProperty("Create");
    expect(streamText.mock.calls[0]?.[0]?.tools).not.toHaveProperty("SpawnSubAgent");
  });

  it("throws when activeTools includes a tool that does not exist", async () => {
    const drainLoop = async () => {
      for await (const _event of runAgentLoop({
        messages: [{ content: "Use missing tool", role: "user" }],
        modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
        profile: {
          ...mainAgentProfile,
          activeTools: ["Read", "MissingTool"],
        },
        streamText: vi.fn(),
        workspaceRoot: "/tmp/workspace",
      })) {
        // drain stream
      }
    };

    await expect(drainLoop()).rejects.toThrow(/MissingTool/);
  });

  it("runs a read-only sub-agent through SpawnSubAgent and returns the summary", async () => {
    const streamText = vi
      .fn()
      .mockReturnValueOnce({
        fullStream: (async function* () {
          yield {
            input: {
              profileId: "read-only-sub-agent",
              prompt: "Find references to runAgentLoop.",
              purpose: "Locate relevant files",
            },
            toolCallId: "tool-1",
            toolName: "SpawnSubAgent",
            type: "tool-call",
          };
          yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
        })(),
      })
      .mockReturnValueOnce({
        fullStream: (async function* () {
          yield { text: "Found src/features/ai-agent/runAgentLoop.ts", type: "text-delta" };
          yield { finishReason: "stop", totalUsage: { totalTokens: 4 }, type: "finish" };
        })(),
      });
    const getLanguageModel = vi.fn().mockReturnValue({});

    const events = [];
    for await (const event of runAgentLoop({
      messages: [{ content: "Inspect the loop", role: "user" }],
      modelProvider: { getLanguageModel },
      profile: mainAgentProfile,
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      events.push(event);
      if (event.type === "tool-call" && event.toolName === "SpawnSubAgent") {
        const execute = streamText.mock.calls[0]?.[0]?.tools.SpawnSubAgent.execute;
        const output = await execute(event.input, {} as never);
        events.push({
          output,
          toolCallId: event.toolCallId,
          toolName: event.toolName,
          type: "tool-result",
        });
      }
    }

    expect(streamText).toHaveBeenCalledTimes(2);
    expect(streamText.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        activeTools: ["Read", "Glob", "Grep", "Search"],
        messages: [
          {
            content: "Purpose: Locate relevant files\n\nFind references to runAgentLoop.",
            role: "user",
          },
        ],
        tools: expect.objectContaining({
          Glob: expect.any(Object),
          Grep: expect.any(Object),
          Read: expect.any(Object),
          Search: expect.any(Object),
        }),
      }),
    );
    expect(streamText.mock.calls[1]?.[0]?.tools).not.toHaveProperty("SpawnSubAgent");
    expect(events).toContainEqual({
      output: {
        profileId: "read-only-sub-agent",
        status: "completed",
        summary: "Found src/features/ai-agent/runAgentLoop.ts",
      },
      toolCallId: "tool-1",
      toolName: "SpawnSubAgent",
      type: "tool-result",
    });
  });

  it("returns a structured error for unknown sub-agent profiles", async () => {
    const streamText = vi.fn().mockReturnValue({
      fullStream: (async function* () {
        yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
      })(),
    });

    for await (const _event of runAgentLoop({
      messages: [{ content: "Use sub-agent", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: mainAgentProfile,
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    const execute = streamText.mock.calls[0]?.[0]?.tools.SpawnSubAgent.execute;
    await expect(
      execute(
        {
          profileId: "missing-sub-agent",
          prompt: "Look around",
          purpose: "Unknown profile test",
        },
        {} as never,
      ),
    ).resolves.toEqual({
      message: "Unknown sub-agent profile: missing-sub-agent",
      profileId: "missing-sub-agent",
      status: "error",
    });
  });

  it("limits sub-agent spawns per main agent run", async () => {
    const streamText = vi
      .fn()
      .mockReturnValueOnce({
        fullStream: (async function* () {
          yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
        })(),
      })
      .mockReturnValue({
        fullStream: (async function* () {
          yield { text: "done", type: "text-delta" };
          yield { finishReason: "stop", totalUsage: { totalTokens: 1 }, type: "finish" };
        })(),
      });

    for await (const _event of runAgentLoop({
      maxSubAgentSpawns: 1,
      messages: [{ content: "Use sub-agent", role: "user" }],
      modelProvider: { getLanguageModel: vi.fn().mockReturnValue({}) },
      profile: mainAgentProfile,
      streamText,
      workspaceRoot: "/tmp/workspace",
    })) {
      // drain stream
    }

    const execute = streamText.mock.calls[0]?.[0]?.tools.SpawnSubAgent.execute;
    await expect(
      execute(
        {
          profileId: "read-only-sub-agent",
          prompt: "First",
          purpose: "First investigation",
        },
        {} as never,
      ),
    ).resolves.toMatchObject({ status: "completed" });
    await expect(
      execute(
        {
          profileId: "read-only-sub-agent",
          prompt: "Second",
          purpose: "Second investigation",
        },
        {} as never,
      ),
    ).resolves.toEqual({
      message: "Sub-agent spawn limit exceeded: 1",
      profileId: "read-only-sub-agent",
      status: "error",
    });
  });
});
