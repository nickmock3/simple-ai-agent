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
});
