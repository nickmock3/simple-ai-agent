import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../app/App";

describe("WorkspaceBar", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("starts without an active workspace", () => {
    render(<App />);

    expect(screen.getByText("未選択")).toBeInTheDocument();
    expect(screen.getByText("ワークスペースを選択してください。")).toBeInTheDocument();
  });

  it("keeps only meaningful header actions available", () => {
    render(<App />);

    expect(screen.getByRole("button", { name: "ワークスペースを開く" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "テンプレートを適用" })).toBeDisabled();
    expect(screen.queryByLabelText("保存状態")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "ペイン表示を切り替え" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "表示設定" })).not.toBeInTheDocument();
  });

  it("shows the selected workspace returned by the API", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ workspaceRoot: "/Users/ryo/project" }), {
        headers: { "content-type": "application/json" },
        status: 200,
      }),
    );

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));

    await waitFor(() => {
      expect(screen.getByText("/Users/ryo/project")).toBeInTheDocument();
    });
  });

  it("shows a fallback error when native workspace selection fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "workspace_selection_failed",
          message: "Native picker unavailable",
        }),
        { headers: { "content-type": "application/json" }, status: 500 },
      ),
    );

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Native picker unavailable");
    });
    expect(screen.getByLabelText("フォールバック用パス入力")).toBeInTheDocument();
  });

  it("applies the new workspace template and refreshes the workspace view", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/Users/ryo/project");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);

      if (url === "/api/workspace/validate" && init?.method === "POST") {
        return new Response(JSON.stringify({ workspaceRoot: "/Users/ryo/project" }), {
          headers: { "content-type": "application/json" },
          status: 200,
        });
      }

      if (url === "/api/workspace/template" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            createdDirectories: ["notes", "tasks", "tasks/open", "tasks/done"],
            createdFiles: ["AGENTS.md"],
            skippedExisting: [],
            workspaceRoot: "/Users/ryo/project",
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        );
      }

      if (url.includes("/api/files/tree")) {
        return new Response(JSON.stringify({ entries: [] }), {
          headers: { "content-type": "application/json" },
          status: 200,
        });
      }

      return new Response(JSON.stringify({ providerId: "deepseek", providers: [] }), {
        headers: { "content-type": "application/json" },
        status: 200,
      });
    });

    render(<App />);

    await screen.findByText("/Users/ryo/project");
    fireEvent.click(screen.getByRole("button", { name: "テンプレートを適用" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("テンプレートを適用しました");
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/workspace/template", {
      body: JSON.stringify({ workspaceRoot: "/Users/ryo/project" }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
  });
});
