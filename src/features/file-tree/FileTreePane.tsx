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

type FileTreePaneProps = {
  workspaceRoot: string | null;
  selectedPath: string | null;
  onFileSelected(path: string): void;
};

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

  const visibleFiles = useMemo(
    () => items.filter((item) => item.kind === "file").length,
    [items],
  );

  return (
    <aside className="pane file-tree-pane" aria-label="ファイルツリー">
      <div className="pane-heading">
        <h2>ファイル</h2>
        <span>{items.length}/100</span>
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
      <ul className="file-list" aria-label="ファイルツリー">
        {items.map((item) => (
          <li key={item.path}>
            {item.kind === "file" ? (
              <button
                type="button"
                className="file-tree-item"
                aria-current={selectedPath === item.path ? "true" : undefined}
                onClick={() => onFileSelected(item.path)}
              >
                {item.path}
              </button>
            ) : (
              <span className="file-tree-directory">{item.path}</span>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
