import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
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

type FileOperationEvent =
  | {
      kind: "directory" | "file";
      operation: "create";
      path: string;
    }
  | {
      operation: "delete";
      path: string;
    }
  | {
      newPath: string;
      operation: "rename";
      path: string;
    };

type FileTreePaneProps = {
  dirtyPaths?: string[];
  onFileOperation?: (operation: FileOperationEvent) => void;
  refreshKey?: number;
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
  dirtyPaths = [],
  onFileOperation,
  refreshKey: externalRefreshKey = 0,
  workspaceRoot,
  selectedPath,
  onFileSelected,
}: FileTreePaneProps) {
  const [filter, setFilter] = useState("");
  const [items, setItems] = useState<FileTreeItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isTruncated, setIsTruncated] = useState(false);
  const [operationMode, setOperationMode] = useState<"create-directory" | "create-file" | "rename" | null>(
    null,
  );
  const [operationPath, setOperationPath] = useState("");
  const [internalRefreshKey, setInternalRefreshKey] = useState(0);
  const [activeItem, setActiveItem] = useState<Pick<FileTreeNode, "kind" | "path"> | null>(null);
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
  }, [externalRefreshKey, filter, internalRefreshKey, workspaceRoot]);

  useEffect(() => {
    setCollapsedDirectories(new Set());
    setActiveItem(null);
    setOperationMode(null);
    setOperationPath("");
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

  function selectedOperationTarget() {
    if (activeItem) {
      return activeItem;
    }
    if (selectedPath) {
      return { kind: "file" as const, path: selectedPath };
    }
    return null;
  }

  function hasDirtyFile(targetPath: string) {
    return dirtyPaths.some(
      (dirtyPath) => dirtyPath === targetPath || dirtyPath.startsWith(`${targetPath}/`),
    );
  }

  function openOperationForm(mode: "create-directory" | "create-file" | "rename") {
    setErrorMessage(null);
    setOperationMode(mode);
    if (mode === "rename") {
      const target = selectedOperationTarget();
      if (!target) {
        setErrorMessage("名前変更する項目を選択してください");
        setOperationMode(null);
        return;
      }
      if (hasDirtyFile(target.path)) {
        setErrorMessage("未保存の変更があるファイルは削除または名前変更できません");
        setOperationMode(null);
        return;
      }
      setOperationPath(target.path);
      return;
    }
    setOperationPath("");
  }

  async function runFileOperation(operation: FileOperationEvent) {
    if (!workspaceRoot) {
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/files/operations", {
        body: JSON.stringify({
          ...operation,
          workspaceRoot,
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const parsedError = z.object({ message: z.string() }).safeParse(body);
        throw new Error(
          parsedError.success ? parsedError.data.message : "ファイル操作に失敗しました",
        );
      }

      setOperationMode(null);
      setOperationPath("");
      setInternalRefreshKey((current) => current + 1);
      onFileOperation?.(operation);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "ファイル操作に失敗しました",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function submitOperationForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedPath = operationPath.trim();
    if (!trimmedPath || !operationMode) {
      setErrorMessage("操作するパスを入力してください");
      return;
    }

    if (operationMode === "create-file") {
      await runFileOperation({
        kind: "file",
        operation: "create",
        path: trimmedPath,
      });
      return;
    }

    if (operationMode === "create-directory") {
      await runFileOperation({
        kind: "directory",
        operation: "create",
        path: trimmedPath,
      });
      return;
    }

    const target = selectedOperationTarget();
    if (!target) {
      setErrorMessage("名前変更する項目を選択してください");
      return;
    }
    if (hasDirtyFile(target.path)) {
      setErrorMessage("未保存の変更があるファイルは削除または名前変更できません");
      return;
    }
    if (!window.confirm(`${target.path} の名前を変更しますか?`)) {
      return;
    }

    await runFileOperation({
      newPath: trimmedPath,
      operation: "rename",
      path: target.path,
    });
  }

  async function deleteSelectedItem() {
    const target = selectedOperationTarget();
    setErrorMessage(null);

    if (!target) {
      setErrorMessage("削除する項目を選択してください");
      return;
    }
    if (hasDirtyFile(target.path)) {
      setErrorMessage("未保存の変更があるファイルは削除または名前変更できません");
      return;
    }
    if (!window.confirm(`${target.path} を削除しますか?`)) {
      return;
    }

    await runFileOperation({
      operation: "delete",
      path: target.path,
    });
  }

  const operationSubmitLabel =
    operationMode === "create-file"
      ? "作成する"
      : operationMode === "create-directory"
        ? "作成する"
        : "名前を変更する";

  return (
    <aside className="pane file-tree-pane" aria-label="ファイルツリー">
      <div className="pane-heading">
        <h2>EXPLORER</h2>
        <div className="pane-heading-actions">
          <button
            type="button"
            className="icon-action"
            disabled={!workspaceRoot}
            aria-label="ファイルを作成"
            onClick={() => openOperationForm("create-file")}
          >
            +
          </button>
          <button
            type="button"
            className="icon-action"
            disabled={!workspaceRoot}
            aria-label="ディレクトリを作成"
            onClick={() => openOperationForm("create-directory")}
          >
            □
          </button>
          <button
            type="button"
            className="icon-action"
            disabled={!workspaceRoot}
            aria-label="選択中の項目名を変更"
            onClick={() => openOperationForm("rename")}
          >
            I
          </button>
          <button
            type="button"
            className="icon-action"
            disabled={!workspaceRoot}
            aria-label="選択中の項目を削除"
            onClick={() => {
              void deleteSelectedItem();
            }}
          >
            ×
          </button>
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
      {operationMode ? (
        <form className="file-operation-form" onSubmit={(event) => void submitOperationForm(event)}>
          <label className="filter-field">
            <span>{operationMode === "rename" ? "変更後のパス" : "作成するパス"}</span>
            <input
              type="text"
              aria-label={operationMode === "rename" ? "変更後のパス" : "作成するパス"}
              disabled={!workspaceRoot || isLoading}
              value={operationPath}
              onChange={(event) => setOperationPath(event.target.value)}
            />
          </label>
          <div className="file-operation-actions">
            <button type="submit" className="secondary-action" disabled={!workspaceRoot || isLoading}>
              {operationSubmitLabel}
            </button>
            <button
              type="button"
              className="secondary-action"
              disabled={isLoading}
              onClick={() => {
                setOperationMode(null);
                setOperationPath("");
              }}
            >
              キャンセル
            </button>
          </div>
        </form>
      ) : null}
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
                    setActiveItem({ kind: node.kind, path: node.path });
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
