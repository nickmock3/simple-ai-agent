import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { FiEdit2, FiFilePlus, FiFolderPlus, FiSearch, FiTrash2, FiX } from "react-icons/fi";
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
  footer?: ReactNode;
  onFileOperation?: (operation: FileOperationEvent) => void;
  refreshKey?: number;
  showNoisyDirectories?: boolean;
  workspaceRoot: string | null;
  selectedPath: string | null;
  onFileSelected(path: string): void;
};

type OperationMode = "create-directory" | "create-file" | "rename";

type OperationTarget = Pick<FileTreeNode, "kind" | "path">;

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
  footer,
  onFileOperation,
  refreshKey: externalRefreshKey = 0,
  showNoisyDirectories = false,
  workspaceRoot,
  selectedPath,
  onFileSelected,
}: FileTreePaneProps) {
  const [filter, setFilter] = useState("");
  const [items, setItems] = useState<FileTreeItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isTruncated, setIsTruncated] = useState(false);
  const [operationMode, setOperationMode] = useState<OperationMode | null>(null);
  const [operationPath, setOperationPath] = useState("");
  const [internalRefreshKey, setInternalRefreshKey] = useState(0);
  const [activeItem, setActiveItem] = useState<OperationTarget | null>(null);
  const [actionMenuTarget, setActionMenuTarget] = useState<FileTreeNode | null>(null);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterInputRef = useRef<HTMLInputElement | null>(null);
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
    if (showNoisyDirectories) {
      url.searchParams.set("includeNoisyDirectories", "true");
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
  }, [externalRefreshKey, filter, internalRefreshKey, showNoisyDirectories, workspaceRoot]);

  useEffect(() => {
    setCollapsedDirectories(new Set());
    setActiveItem(null);
    setActionMenuTarget(null);
    setOperationMode(null);
    setOperationPath("");
    setFilter("");
    setIsFilterOpen(false);
  }, [workspaceRoot]);

  useEffect(() => {
    if (isFilterOpen) {
      filterInputRef.current?.focus();
    }
  }, [isFilterOpen]);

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

  function selectedOperationTarget(target?: OperationTarget | null) {
    if (target) {
      return target;
    }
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

  function openOperationForm(mode: OperationMode, target?: OperationTarget | null) {
    setErrorMessage(null);
    setActionMenuTarget(null);
    setOperationMode(mode);
    if (mode === "rename") {
      const operationTarget = selectedOperationTarget(target);
      if (!operationTarget) {
        setErrorMessage("名前変更する項目を選択してください");
        setOperationMode(null);
        return;
      }
      if (hasDirtyFile(operationTarget.path)) {
        setErrorMessage("未保存の変更があるファイルは削除または名前変更できません");
        setOperationMode(null);
        return;
      }
      setActiveItem(operationTarget);
      setOperationPath(operationTarget.path);
      return;
    }

    setOperationPath(target?.kind === "directory" ? `${target.path}/` : "");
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

  async function deleteSelectedItem(targetOverride?: OperationTarget | null) {
    const target = selectedOperationTarget(targetOverride);
    setErrorMessage(null);
    setActionMenuTarget(null);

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

  function activateTreeItem(node: FileTreeNode) {
    setActiveItem({ kind: node.kind, path: node.path });
    if (node.kind === "directory") {
      toggleDirectory(node.path);
      return;
    }
    onFileSelected(node.path);
  }

  function openActionMenu(node: FileTreeNode) {
    setActiveItem({ kind: node.kind, path: node.path });
    setActionMenuTarget(node);
    setErrorMessage(null);
  }

  function clearFilter() {
    setFilter("");
    setIsFilterOpen(true);
    requestAnimationFrame(() => filterInputRef.current?.focus());
  }

  function closeFilter() {
    setFilter("");
    setIsFilterOpen(false);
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
            className="icon-action file-tree-toolbar-action"
            disabled={!workspaceRoot}
            aria-label="ファイルを作成"
            onClick={() => openOperationForm("create-file")}
          >
            <FiFilePlus aria-hidden="true" focusable="false" />
          </button>
          <button
            type="button"
            className="icon-action file-tree-toolbar-action"
            disabled={!workspaceRoot}
            aria-label="フォルダを作成"
            onClick={() => openOperationForm("create-directory")}
          >
            <FiFolderPlus aria-hidden="true" focusable="false" />
          </button>
          <button
            type="button"
            className="icon-action file-tree-toolbar-action file-tree-rename-action"
            disabled={!workspaceRoot}
            aria-label="選択中の項目名を変更"
            onClick={() => openOperationForm("rename")}
          >
            <FiEdit2 aria-hidden="true" focusable="false" />
          </button>
          <button
            type="button"
            className="icon-action file-tree-toolbar-action"
            disabled={!workspaceRoot}
            aria-label="選択中の項目を削除"
            onClick={() => {
              void deleteSelectedItem();
            }}
          >
            <FiTrash2 aria-hidden="true" focusable="false" />
          </button>
        </div>
      </div>
      <div className="workspace-tree-root">
        <span>{workspaceRoot ? getBasename(workspaceRoot).toUpperCase() : "NO WORKSPACE"}</span>
        <span className="file-count">{items.length}</span>
        <button
          type="button"
          className="icon-action"
          disabled={!workspaceRoot}
          aria-label="ファイルフィルターを開く"
          aria-expanded={isFilterOpen}
          onClick={() => setIsFilterOpen(true)}
        >
          <FiSearch aria-hidden="true" focusable="false" />
        </button>
      </div>
      {isFilterOpen ? (
        <div className="file-filter-bar">
          <label className="filter-field file-filter-field">
            <span>ファイルを絞り込む</span>
            <input
              ref={filterInputRef}
              type="search"
              placeholder="名前で絞り込み"
              disabled={!workspaceRoot}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  closeFilter();
                }
              }}
            />
          </label>
          <button
            type="button"
            className="icon-action"
            disabled={!workspaceRoot}
            aria-label={filter ? "ファイルフィルターをクリア" : "ファイルフィルターを閉じる"}
            onClick={filter ? clearFilter : closeFilter}
          >
            <FiX aria-hidden="true" focusable="false" />
          </button>
        </div>
      ) : null}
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
            const isMenuOpen = actionMenuTarget?.path === node.path;
            const menuLabel = `${node.name} の操作`;
            const operationTarget = { kind: node.kind, path: node.path };

            return (
              <li key={node.path} role="presentation">
                <div
                  className={
                    isDirectory
                      ? "file-tree-row file-tree-directory"
                      : "file-tree-row file-tree-item"
                  }
                  role="treeitem"
                  tabIndex={0}
                  aria-label={node.name}
                  aria-current={selectedPath === node.path ? "true" : undefined}
                  aria-expanded={isDirectory ? isExpanded : undefined}
                  aria-level={depth + 1}
                  style={{ paddingInlineStart: `${10 + depth * 18}px` }}
                  onClick={() => {
                    activateTreeItem(node);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    openActionMenu(node);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      activateTreeItem(node);
                      return;
                    }
                    if (
                      event.key === "ContextMenu" ||
                      (event.key === "F10" && event.shiftKey)
                    ) {
                      event.preventDefault();
                      openActionMenu(node);
                    }
                  }}
                >
                  <span className="file-tree-row-label">{node.name}</span>
                  <button
                    type="button"
                    className="file-tree-action-button"
                    aria-label={menuLabel}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    onClick={(event) => {
                      event.stopPropagation();
                      openActionMenu(node);
                    }}
                  >
                    ⋯
                  </button>
                </div>
                {isMenuOpen ? (
                  <div className="file-tree-action-menu" role="menu" aria-label={menuLabel}>
                    {isDirectory ? (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openOperationForm("create-file", operationTarget)}
                        >
                          ファイルを作成
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openOperationForm("create-directory", operationTarget)}
                        >
                          ディレクトリを作成
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openOperationForm("rename", operationTarget)}
                    >
                      名前を変更
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        void deleteSelectedItem(operationTarget);
                      }}
                    >
                      削除
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      {footer}
    </aside>
  );
}
