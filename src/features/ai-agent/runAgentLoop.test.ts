import { describe, expect, it, vi } from "vitest";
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
        activeTools: ["Read", "Glob", "Grep", "Search", "Edit", "Create", "CreateDirectory"],
        messages: [{ content: "Read README", role: "user" }],
        model: { modelId: "deepseek-v4-pro" },
        system: mainAgentProfile.systemPrompt,
        tools: expect.objectContaining({
          Create: expect.any(Object),
          CreateDirectory: expect.any(Object),
          Edit: expect.any(Object),
          Glob: expect.any(Object),
          Grep: expect.any(Object),
          Read: expect.any(Object),
          Search: expect.any(Object),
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
});
