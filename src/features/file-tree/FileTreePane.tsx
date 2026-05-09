import { useEffect, useMemo, useState } from "react";
import { z } from "zod";

const fileTreeItemSchema = z.object({
  kind: z.enum(["directory", "file"]),
  path: z.string(),
});

const fileTreeResponseSchema = z.object({
  items: z.array(fileTreeItemSchema),
  limit: z.number(),
  truncated: z.boolean(),
});

type FileTreeItem = z.infer<typeof fileTreeItemSchema>;

type FileTreeNode = {
  kind: "directory" | "file";
  name: string;
  path: string;
  children: FileTreeNode[];
};

type FileTreePaneProps = {
  workspaceRoot: string | null;
  selectedPath: string | null;
  onFileSelected(path: string): void;
};

function getBasename(path: string) {
  const segments = path.split("/").filter(Boolean);
  return segments.at(-1) ?? path;
}

function ensureDirectory(
  nodesByPath: Map<string, FileTreeNode>,
  path: string,
): FileTreeNode {
  const existing = nodesByPath.get(path);
  if (existing) {
    return existing;
  }

  const node: FileTreeNode = {
    kind: "directory",
    name: getBasename(path),
    path,
    children: [],
  };
  nodesByPath.set(path, node);

  const parentPath = path.split("/").slice(0, -1).join("/");
  if (parentPath) {
    ensureDirectory(nodesByPath, parentPath).children.push(node);
  }

  return node;
}

function buildTree(items: FileTreeItem[]) {
  const rootNodes: FileTreeNode[] = [];
  const nodesByPath = new Map<string, FileTreeNode>();

  for (const item of items) {
    const segments = item.path.split("/").filter(Boolean);
    const parentPath = segments.slice(0, -1).join("/");

    if (parentPath) {
      ensureDirectory(nodesByPath, parentPath);
    }

    if (item.kind === "directory") {
      ensureDirectory(nodesByPath, item.path);
      continue;
    }

    if (!nodesByPath.has(item.path)) {
      nodesByPath.set(item.path, {
        kind: "file",
        name: getBasename(item.path),
        path: item.path,
        children: [],
      });
    }
  }

  for (const node of nodesByPath.values()) {
    const parentPath = node.path.split("/").slice(0, -1).join("/");
    if (!parentPath) {
      rootNodes.push(node);
      continue;
    }

    const parentNode = nodesByPath.get(parentPath);
    if (parentNode && !parentNode.children.some((child) => child.path === node.path)) {
      parentNode.children.push(node);
    }
  }

  const sortNodes = (nodes: FileTreeNode[]) => {
    nodes.sort((left, right) => {
      if (left.kind !== right.kind) {
        return left.kind === "directory" ? -1 : 1;
      }
      return left.name.localeCompare(right.name);
    });
    for (const node of nodes) {
      sortNodes(node.children);
    }
  };

  sortNodes(rootNodes);
  return rootNodes;
}

function flattenVisibleTree(
  nodes: FileTreeNode[],
  collapsedDirectories: Set<string>,
  isFiltering: boolean,
  depth = 0,
): Array<{ node: FileTreeNode; depth: number }> {
  return nodes.flatMap((node) => {
    const row = { node, depth };
    if (
      node.kind === "file" ||
      (!isFiltering && collapsedDirectories.has(node.path))
    ) {
      return [row];
    }

    return [
      row,
      ...flattenVisibleTree(
        node.children,
        collapsedDirectories,
        isFiltering,
        depth + 1,
      ),
    ];
  });
}

export function FileTreePane({
  workspaceRoot,
  selectedPath,
  onFileSelected,
}: FileTreePaneProps) {
  const [filter, setFilter] = useState("");
  const [items, setItems] = useState<FileTreeItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isTruncated, setIsTruncated] = useState(false);
  const [collapsedDirectories, setCollapsedDirectories] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    if (!workspaceRoot) {
      setItems([]);
      setErrorMessage(null);
      setIsTruncated(false);
      return;
    }

    const abortController = new AbortController();
    const url = new URL("/api/files/tree", window.location.origin);
    url.searchParams.set("workspaceRoot", workspaceRoot);
    if (filter.trim()) {
      url.searchParams.set("filter", filter.trim());
    }

    setIsLoading(true);
    setErrorMessage(null);

    fetch(url, { signal: abortController.signal })
      .then(async (response) => {
        const body: unknown = await response.json();
        if (!response.ok) {
          const parsedError = z.object({ message: z.string() }).safeParse(body);
          throw new Error(
            parsedError.success
              ? parsedError.data.message
              : "ファイルツリーの取得に失敗しました",
          );
        }
        return fileTreeResponseSchema.parse(body);
      })
      .then((body) => {
        setItems(body.items);
        setIsTruncated(body.truncated);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setItems([]);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "ファイルツリーの取得に失敗しました",
        );
      })
      .finally(() => {
        if (!abortController.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => abortController.abort();
  }, [filter, workspaceRoot]);

  useEffect(() => {
    setCollapsedDirectories(new Set());
  }, [workspaceRoot]);

  const visibleFiles = useMemo(
    () => items.filter((item) => item.kind === "file").length,
    [items],
  );
  const treeNodes = useMemo(() => buildTree(items), [items]);
  const isFiltering = filter.trim().length > 0;
  const visibleRows = useMemo(
    () => flattenVisibleTree(treeNodes, collapsedDirectories, isFiltering),
    [collapsedDirectories, isFiltering, treeNodes],
  );

  function toggleDirectory(path: string) {
    setCollapsedDirectories((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }

  return (
    <aside className="pane file-tree-pane" aria-label="ファイルツリー">
      <div className="pane-heading">
        <h2>EXPLORER</h2>
        <div className="pane-heading-actions" aria-hidden="true">
          <span>...</span>
          <span>+</span>
        </div>
      </div>
      <div className="workspace-tree-root">
        <span>{workspaceRoot ? getBasename(workspaceRoot).toUpperCase() : "NO WORKSPACE"}</span>
        <span className="file-count">{items.length}</span>
      </div>
      <label className="filter-field">
        <span>ファイルを絞り込む</span>
        <input
          type="search"
          placeholder="名前で絞り込み"
          disabled={!workspaceRoot}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      </label>
      {!workspaceRoot ? (
        <p className="pane-empty">ワークスペースを選択するとファイルを表示します。</p>
      ) : null}
      {isLoading ? <p className="pane-empty">読み込み中...</p> : null}
      {errorMessage ? (
        <div className="pane-error" role="alert">
          {errorMessage}
        </div>
      ) : null}
      {isTruncated ? (
        <p className="pane-warning">
          100件まで表示しています。フィルターで絞り込んでください。
        </p>
      ) : null}
      {workspaceRoot && !isLoading && !errorMessage && visibleFiles === 0 ? (
        <p className="pane-empty">表示できるファイルがありません。</p>
      ) : null}
      <div className="file-tree-scroll-area">
        <ul className="file-list" role="tree" aria-label="ファイルツリー">
          {visibleRows.map(({ node, depth }) => {
            const isDirectory = node.kind === "directory";
            const isExpanded =
              isDirectory && (isFiltering || !collapsedDirectories.has(node.path));

            return (
              <li key={node.path} role="presentation">
                <button
                  type="button"
                  className={
                    isDirectory
                      ? "file-tree-row file-tree-directory"
                      : "file-tree-row file-tree-item"
                  }
                  role="treeitem"
                  aria-current={selectedPath === node.path ? "true" : undefined}
                  aria-expanded={isDirectory ? isExpanded : undefined}
                  aria-level={depth + 1}
                  style={{ paddingInlineStart: `${10 + depth * 18}px` }}
                  onClick={() => {
                    if (isDirectory) {
                      toggleDirectory(node.path);
                      return;
                    }
                    onFileSelected(node.path);
                  }}
                >
                  {node.name}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
