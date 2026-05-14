import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileTreePane } from "./FileTreePane";

const originalFetch = globalThis.fetch;
const originalConfirm = globalThis.confirm;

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
  globalThis.fetch = fetchMock as typeof fetch;
  return fetchMock;
}

describe("FileTreePane", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.confirm = originalConfirm;
    vi.restoreAllMocks();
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
    fireEvent.click(screen.getByRole("button", { name: "ファイルフィルターを開く" }));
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

  it("expands the compact file filter and clears the active filter", async () => {
    const fetchMock = mockFileTreeFetch();

    render(
      <FileTreePane
        onFileSelected={vi.fn()}
        selectedPath={null}
        workspaceRoot="/tmp/workspace"
      />,
    );

    await screen.findByRole("treeitem", { name: "README.md" });
    expect(
      screen.queryByRole("searchbox", { name: "ファイルを絞り込む" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ファイルフィルターを開く" }));
    const searchbox = screen.getByRole("searchbox", { name: "ファイルを絞り込む" });
    expect(searchbox).toHaveFocus();

    fireEvent.change(searchbox, { target: { value: "README" } });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          href: expect.stringContaining("filter=README"),
        }),
        expect.any(Object),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "ファイルフィルターをクリア" }));
    expect(screen.getByRole("searchbox", { name: "ファイルを絞り込む" })).toHaveValue("");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          href: expect.not.stringContaining("filter="),
        }),
        expect.any(Object),
      );
    });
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

  it("creates directories from an accessible folder icon button", async () => {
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
    const createFolderButton = screen.getByRole("button", { name: "フォルダを作成" });

    expect(createFolderButton.querySelector("svg")).toBeInTheDocument();

    fireEvent.click(createFolderButton);
    fireEvent.change(screen.getByLabelText("作成するパス"), {
      target: { value: "docs" },
    });
    fireEvent.click(screen.getByRole("button", { name: "作成する" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/files/operations",
        expect.objectContaining({
          body: JSON.stringify({
            kind: "directory",
            operation: "create",
            path: "docs",
            workspaceRoot: "/tmp/workspace",
          }),
          method: "POST",
        }),
      );
    });
  });

  it("uses compact icon-only buttons for left pane file operations", async () => {
    mockFileTreeFetch();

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

    for (const label of [
      "ファイルを作成",
      "フォルダを作成",
      "選択中の項目名を変更",
      "選択中の項目を削除",
    ]) {
      const button = screen.getByRole("button", { name: label });
      expect(button).toHaveClass("file-tree-toolbar-action");
    }

    expect(screen.getByRole("button", { name: "ファイルを作成" })).toHaveTextContent("+");
    expect(screen.getByRole("button", { name: "フォルダを作成" }).querySelector("svg")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "選択中の項目名を変更" }).querySelector("svg"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "選択中の項目を削除" }).querySelector("svg"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "選択中の項目名を変更" })).toHaveClass(
      "file-tree-rename-action",
    );
  });

  it("opens item action menus from file and directory rows", async () => {
    const fetchMock = mockFileTreeFetch();
    const onFileOperation = vi.fn();
    globalThis.confirm = vi.fn(() => true) as typeof confirm;

    render(
      <FileTreePane
        dirtyPaths={[]}
        onFileOperation={onFileOperation}
        onFileSelected={vi.fn()}
        selectedPath={null}
        workspaceRoot="/tmp/workspace"
      />,
    );

    await screen.findByRole("treeitem", { name: "README.md" });
    fireEvent.click(screen.getByRole("button", { name: "README.md の操作" }));

    expect(screen.getByRole("menu", { name: "README.md の操作" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "名前を変更" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "削除" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "ファイルを作成" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "名前を変更" }));
    expect(screen.getByLabelText("変更後のパス")).toHaveValue("README.md");

    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    fireEvent.click(screen.getByRole("button", { name: "src の操作" }));

    expect(screen.getByRole("menu", { name: "src の操作" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "ファイルを作成" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "ディレクトリを作成" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "名前を変更" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "削除" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "ファイルを作成" }));
    expect(screen.getByLabelText("作成するパス")).toHaveValue("src/");

    fireEvent.change(screen.getByLabelText("作成するパス"), {
      target: { value: "src/new-file.ts" },
    });
    fireEvent.click(screen.getByRole("button", { name: "作成する" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/files/operations",
        expect.objectContaining({
          body: JSON.stringify({
            kind: "file",
            operation: "create",
            path: "src/new-file.ts",
            workspaceRoot: "/tmp/workspace",
          }),
          method: "POST",
        }),
      );
    });
  });

  it("supports context menu and keyboard access for item actions", async () => {
    const fetchMock = mockFileTreeFetch();
    globalThis.confirm = vi.fn(() => true) as typeof confirm;

    render(
      <FileTreePane
        dirtyPaths={[]}
        onFileOperation={vi.fn()}
        onFileSelected={vi.fn()}
        selectedPath={null}
        workspaceRoot="/tmp/workspace"
      />,
    );

    const readme = await screen.findByRole("treeitem", { name: "README.md" });
    fireEvent.contextMenu(readme);
    fireEvent.click(screen.getByRole("menuitem", { name: "削除" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/files/operations",
        expect.objectContaining({
          body: JSON.stringify({
            operation: "delete",
            path: "README.md",
            workspaceRoot: "/tmp/workspace",
          }),
          method: "POST",
        }),
      );
    });

    const sourceDirectory = screen.getByRole("treeitem", { name: "src" });
    fireEvent.keyDown(sourceDirectory, { key: "F10", shiftKey: true });
    expect(screen.getByRole("menu", { name: "src の操作" })).toBeInTheDocument();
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
    globalThis.confirm = vi.fn(() => true) as typeof confirm;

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
