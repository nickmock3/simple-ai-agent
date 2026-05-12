import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

vi.mock("../features/workspace/WorkspaceBar", () => ({
  WorkspaceBar: ({
    onWorkspaceSelected,
    workspaceRoot,
  }: {
    onWorkspaceSelected: (workspaceRoot: string) => void;
    workspaceRoot: string | null;
  }) => (
    <div>
      <span>workspace {workspaceRoot ?? "none"}</span>
      <button type="button" onClick={() => onWorkspaceSelected("/tmp/workspace")}>
        ワークスペースを開く
      </button>
    </div>
  ),
}));

vi.mock("../features/file-tree/FileTreePane", () => ({
  FileTreePane: ({ refreshKey }: { refreshKey: number }) => (
    <aside aria-label="ファイルツリー">
      <span>file tree refresh {refreshKey}</span>
    </aside>
  ),
}));

vi.mock("../features/editor/EditorPane", () => ({
  EditorPane: ({
    onSendSelectionToChat,
  }: {
    onSendSelectionToChat?: (text: string) => void;
  }) => (
    <section aria-label="テキストエディター">
      <button type="button" onClick={() => onSendSelectionToChat?.("selected editor text")}>
        選択範囲をチャットへ送る
      </button>
    </section>
  ),
}));

vi.mock("../features/ai-chat/ChatPane", () => ({
  ChatPane: ({
    appendedTextRequest,
    onAppliedEdit,
  }: {
    appendedTextRequest?: { id: number; text: string } | null;
    onAppliedEdit?: (proposal: { operation: "create" | "createDirectory" | "edit"; path: string }) => void;
  }) => (
    <aside aria-label="AIチャット">
      <span>appended text {appendedTextRequest?.text ?? "none"}</span>
      <button
        type="button"
        onClick={() => onAppliedEdit?.({ operation: "create", path: "docs/new.md" })}
      >
        apply create
      </button>
    </aside>
  ),
}));

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("renders the three-pane editor shell", () => {
    render(<App />);

    expect(screen.getByRole("main", { name: "シンプルAIエージェント" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ワークスペースを開く" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "ファイルツリー" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "テキストエディター" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "AIチャット" })).toBeInTheDocument();
  });

  it("saves a selected workspace root to localStorage", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));

    expect(localStorage.getItem("simple-ai-agent:last-workspace-root")).toBe("/tmp/workspace");
    expect(screen.getByText("workspace /tmp/workspace")).toBeInTheDocument();
  });

  it("restores a stored workspace root only after server validation succeeds", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/tmp/stored-workspace");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ workspaceRoot: "/private/tmp/stored-workspace" }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    );

    render(<App />);

    expect(screen.getByText("workspace none")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("workspace /private/tmp/stored-workspace")).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/workspace/validate", {
      body: JSON.stringify({ workspaceRoot: "/tmp/stored-workspace" }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
    expect(localStorage.getItem("simple-ai-agent:last-workspace-root")).toBe(
      "/private/tmp/stored-workspace",
    );
  });

  it("removes a stored workspace root when server validation fails", async () => {
    localStorage.setItem("simple-ai-agent:last-workspace-root", "/tmp/deleted-workspace");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ code: "workspace_selection_failed", message: "missing" }), {
        headers: { "Content-Type": "application/json" },
        status: 400,
      }),
    );

    render(<App />);

    await waitFor(() => {
      expect(localStorage.getItem("simple-ai-agent:last-workspace-root")).toBeNull();
    });
    expect(screen.getByText("workspace none")).toBeInTheDocument();
  });

  it("refreshes the file tree after an AI create proposal is applied", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));
    expect(screen.getByText("file tree refresh 0")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "apply create" }));

    expect(screen.getByText("file tree refresh 1")).toBeInTheDocument();
  });

  it("passes selected editor text to the chat pane", () => {
    render(<App />);

    expect(screen.getByText("appended text none")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "選択範囲をチャットへ送る" }));

    expect(screen.getByText("appended text selected editor text")).toBeInTheDocument();
  });

  it("resizes the editor and chat panes by dragging the divider and resets them", () => {
    render(<App />);

    const layout = screen.getByRole("region", { name: "エディターワークスペース" });
    vi.spyOn(layout, "getBoundingClientRect").mockReturnValue({
      bottom: 700,
      height: 600,
      left: 0,
      right: 1200,
      toJSON: () => ({}),
      top: 100,
      width: 1200,
      x: 0,
      y: 100,
    });

    const divider = screen.getByRole("separator", { name: "中央ペインとAIチャットの幅を調整" });

    fireEvent.pointerDown(divider, { clientX: 820, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 920, pointerId: 1 });
    fireEvent.pointerUp(window, { pointerId: 1 });

    expect(layout).toHaveStyle({
      gridTemplateColumns: "minmax(250px, 0.78fr) minmax(520px, 670px) 1px 260px",
    });

    fireEvent.click(screen.getByRole("button", { name: "中央ペインとAIチャットの幅をリセット" }));

    expect(layout).not.toHaveAttribute("style");
  });
});
