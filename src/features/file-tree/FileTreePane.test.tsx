import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileTreePane } from "./FileTreePane";

const fileTreeResponse = {
  items: [
    { kind: "file", path: "README.md" },
    { kind: "directory", path: "src" },
    { kind: "directory", path: "src/features" },
    { kind: "file", path: "src/features/App.tsx" },
    { kind: "file", path: "src/index.ts" },
  ],
  limit: 100,
  truncated: false,
};

function mockFileTreeFetch(body = fileTreeResponse) {
  const fetchMock = vi.fn().mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("FileTreePane", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders workspace files as an expandable hierarchical tree", async () => {
    mockFileTreeFetch();

    render(
      <FileTreePane
        onFileSelected={vi.fn()}
        selectedPath={null}
        workspaceRoot="/tmp/workspace"
      />,
    );

    const tree = await screen.findByRole("tree", { name: "ファイルツリー" });
    expect(within(tree).getByRole("treeitem", { name: "README.md" })).toBeInTheDocument();
    expect(within(tree).getByRole("treeitem", { name: "src" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(tree).getByRole("treeitem", { name: "features" })).toHaveAttribute(
      "aria-level",
      "2",
    );
    expect(within(tree).getByRole("treeitem", { name: "App.tsx" })).toHaveAttribute(
      "aria-level",
      "3",
    );

    fireEvent.click(within(tree).getByRole("treeitem", { name: "src" }));

    expect(within(tree).queryByRole("treeitem", { name: "features" })).not.toBeInTheDocument();
    expect(within(tree).queryByRole("treeitem", { name: "index.ts" })).not.toBeInTheDocument();
    expect(within(tree).getByRole("treeitem", { name: "src" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("keeps parent directories visible while filtering matching files", async () => {
    const fetchMock = mockFileTreeFetch();

    render(
      <FileTreePane
        onFileSelected={vi.fn()}
        selectedPath="src/features/App.tsx"
        workspaceRoot="/tmp/workspace"
      />,
    );

    await screen.findByRole("treeitem", { name: "App.tsx" });
    fireEvent.change(screen.getByRole("searchbox", { name: "ファイルを絞り込む" }), {
      target: { value: "App" },
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          href: expect.stringContaining("filter=App"),
        }),
        expect.any(Object),
      );
    });

    expect(screen.getByRole("treeitem", { name: "src" })).toBeInTheDocument();
    expect(screen.getByRole("treeitem", { name: "features" })).toBeInTheDocument();
    expect(screen.getByRole("treeitem", { name: "App.tsx" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("creates files from the left pane and refreshes the file tree", async () => {
    const fetchMock = mockFileTreeFetch();

    render(
      <FileTreePane
        dirtyPaths={[]}
        onFileOperation={vi.fn()}
        onFileSelected={vi.fn()}
        selectedPath={null}
        workspaceRoot="/tmp/workspace"
      />,
    );

    await screen.findByRole("treeitem", { name: "README.md" });
    fireEvent.click(screen.getByRole("button", { name: "ファイルを作成" }));
    fireEvent.change(screen.getByLabelText("作成するパス"), {
      target: { value: "docs/new.md" },
    });
    fireEvent.click(screen.getByRole("button", { name: "作成する" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/files/operations",
        expect.objectContaining({
          body: JSON.stringify({
            kind: "file",
            operation: "create",
            path: "docs/new.md",
            workspaceRoot: "/tmp/workspace",
          }),
          method: "POST",
        }),
      );
    });
    await waitFor(() => {
      expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("/api/files/tree"))).toHaveLength(2);
    });
  });

  it("refreshes the file tree when the external refresh key changes", async () => {
    const fetchMock = mockFileTreeFetch();

    const { rerender } = render(
      <FileTreePane
        onFileSelected={vi.fn()}
        selectedPath={null}
        workspaceRoot="/tmp/workspace"
        refreshKey={0}
      />,
    );

    await screen.findByRole("treeitem", { name: "README.md" });
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("/api/files/tree"))).toHaveLength(1);

    rerender(
      <FileTreePane
        onFileSelected={vi.fn()}
        selectedPath={null}
        workspaceRoot="/tmp/workspace"
        refreshKey={1}
      />,
    );

    await waitFor(() => {
      expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("/api/files/tree"))).toHaveLength(2);
    });
  });

  it("confirms destructive operations and blocks dirty open files", async () => {
    const fetchMock = mockFileTreeFetch();
    const onFileOperation = vi.fn();
    vi.stubGlobal("confirm", vi.fn(() => true));

    render(
      <FileTreePane
        dirtyPaths={["src/index.ts"]}
        onFileOperation={onFileOperation}
        onFileSelected={vi.fn()}
        selectedPath="src/index.ts"
        workspaceRoot="/tmp/workspace"
      />,
    );

    await screen.findByRole("treeitem", { name: "index.ts" });
    fireEvent.click(screen.getByRole("button", { name: "選択中の項目を削除" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "未保存の変更があるファイルは削除または名前変更できません",
    );
    expect(fetchMock).not.toHaveBeenCalledWith("/api/files/operations", expect.anything());

    fireEvent.click(screen.getByRole("button", { name: "選択中の項目名を変更" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "未保存の変更があるファイルは削除または名前変更できません",
    );
    expect(onFileOperation).not.toHaveBeenCalled();
  });
});
