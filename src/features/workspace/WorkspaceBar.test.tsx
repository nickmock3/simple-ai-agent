import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getRouter } from "../../router";

async function renderApp() {
  const router = getRouter({
    history: createMemoryHistory({ initialEntries: ["/editor"] }),
  });

  await act(async () => {
    await router.load();
  });

  return render(<RouterProvider router={router} />);
}

describe("WorkspaceBar", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("starts without an active workspace", async () => {
    await renderApp();

    expect(screen.getByText("未選択")).toBeInTheDocument();
    expect(screen.getByText("ワークスペースを選択してください。")).toBeInTheDocument();
  });

  it("keeps only meaningful header actions available", async () => {
    await renderApp();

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
      new Response(JSON.stringify({ workspaceRoot: "/Users/example/project" }), {
        headers: { "content-type": "application/json" },
        status: 200,
      }),
    );

    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));

    await waitFor(() => {
      expect(screen.getByText("/Users/example/project")).toBeInTheDocument();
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

    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Native picker unavailable");
    });
    expect(screen.getByLabelText("フォールバック用パス入力")).toBeInTheDocument();
  });

  it("applies the new workspace template and refreshes the workspace view", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/Users/example/project");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);

      if (url === "/api/workspace/validate" && init?.method === "POST") {
        return new Response(JSON.stringify({ workspaceRoot: "/Users/example/project" }), {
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
            workspaceRoot: "/Users/example/project",
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        );
      }

      if (url === "/api/workspace/templates" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            templates: [
              {
                id: "built-in/basic-workspace",
                items: [
                  { content: "# AGENTS.md\n", kind: "file", path: "AGENTS.md" },
                  { kind: "directory", path: "notes" },
                ],
                name: "Basic workspace",
                source: "built-in",
              },
            ],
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

    await renderApp();

    await screen.findByText("/Users/example/project");
    fireEvent.click(screen.getByRole("button", { name: "テンプレートを適用" }));
    fireEvent.click(await screen.findByRole("button", { name: "Basic workspace" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("テンプレートを適用しました");
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/workspace/template", {
      body: JSON.stringify({
        templateId: "built-in/basic-workspace",
        workspaceRoot: "/Users/example/project",
      }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
  });

  it("can start with an empty workspace without applying a template", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/Users/example/project");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);

      if (url === "/api/workspace/validate" && init?.method === "POST") {
        return new Response(JSON.stringify({ workspaceRoot: "/Users/example/project" }), {
          headers: { "content-type": "application/json" },
          status: 200,
        });
      }

      if (url === "/api/workspace/templates" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ templates: [] }), {
          headers: { "content-type": "application/json" },
          status: 200,
        });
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

    await renderApp();

    await screen.findByText("/Users/example/project");
    fireEvent.click(screen.getByRole("button", { name: "テンプレートを適用" }));
    fireEvent.click(await screen.findByRole("button", { name: "空のワークスペースとして開始" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("空のワークスペースとして開始しました");
    });
    expect(fetchSpy).not.toHaveBeenCalledWith("/api/workspace/template", expect.anything());
  });

  it("shows user templates and previews planned items before applying", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/Users/example/project");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);

      if (url === "/api/workspace/validate" && init?.method === "POST") {
        return new Response(JSON.stringify({ workspaceRoot: "/Users/example/project" }), {
          headers: { "content-type": "application/json" },
          status: 200,
        });
      }

      if (url === "/api/workspace/templates" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            templates: [
              {
                id: "project-notes",
                items: [
                  { kind: "directory", path: "docs" },
                  { content: "# Plan\n", kind: "file", path: "docs/plan.md" },
                ],
                name: "Project notes",
                source: "user",
              },
            ],
          }),
          { headers: { "content-type": "application/json" }, status: 200 },
        );
      }

      if (url === "/api/workspace/template" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            createdDirectories: ["docs"],
            createdFiles: ["docs/plan.md"],
            skippedExisting: [],
            workspaceRoot: "/Users/example/project",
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

    await renderApp();

    await screen.findByText("/Users/example/project");
    fireEvent.click(screen.getByRole("button", { name: "テンプレートを適用" }));

    expect(await screen.findByText("作成予定: docs")).toBeInTheDocument();
    expect(screen.getByText("作成予定: docs/plan.md")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Project notes" }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith("/api/workspace/template", {
        body: JSON.stringify({
          templateId: "project-notes",
          workspaceRoot: "/Users/example/project",
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
    });
  });
});
