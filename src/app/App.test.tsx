import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";

vi.mock("../features/workspace/WorkspaceBar", () => ({
  WorkspaceBar: ({ onWorkspaceSelected }: { onWorkspaceSelected: (workspaceRoot: string) => void }) => (
    <button type="button" onClick={() => onWorkspaceSelected("/tmp/workspace")}>
      ワークスペースを開く
    </button>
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
  EditorPane: () => <section aria-label="テキストエディター" />,
}));

vi.mock("../features/ai-chat/ChatPane", () => ({
  ChatPane: ({
    onAppliedEdit,
  }: {
    onAppliedEdit?: (proposal: { operation: "create" | "createDirectory" | "edit"; path: string }) => void;
  }) => (
    <aside aria-label="AIチャット">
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
  it("renders the three-pane editor shell", () => {
    render(<App />);

    expect(screen.getByRole("main", { name: "シンプルAIエージェント" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ワークスペースを開く" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "ファイルツリー" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "テキストエディター" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "AIチャット" })).toBeInTheDocument();
  });

  it("refreshes the file tree after an AI create proposal is applied", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));
    expect(screen.getByText("file tree refresh 0")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "apply create" }));

    expect(screen.getByText("file tree refresh 1")).toBeInTheDocument();
  });
});
