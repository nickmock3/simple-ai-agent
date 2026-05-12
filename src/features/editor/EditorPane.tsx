import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { javascript } from "@codemirror/lang-javascript";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";

const fileContentResponseSchema = z.object({
  content: z.string(),
  path: z.string(),
});

type EditorPaneProps = {
  onActivePathChange?: (path: string | null) => void;
  onDirtyStateChange?: (path: string | null, isDirty: boolean) => void;
  refreshKey?: number;
  workspaceRoot: string | null;
  selectedPath: string | null;
};

type EditorTab = {
  content: string;
  errorMessage: string | null;
  isLoading: boolean;
  path: string;
  savedContent: string;
};

function extensionsForPath(path: string | null) {
  if (!path) {
    return [];
  }
  if (/\.(md|markdown)$/i.test(path)) {
    return [markdown()];
  }
  if (/\.(js|jsx|ts|tsx|json|mjs|cjs)$/i.test(path)) {
    return [javascript({ jsx: true, typescript: /\.(ts|tsx)$/i.test(path) })];
  }
  return [];
}

export function EditorPane({
  onActivePathChange,
  onDirtyStateChange,
  refreshKey = 0,
  workspaceRoot,
  selectedPath,
}: EditorPaneProps) {
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const activePathRef = useRef(activePath);
  const tabsRef = useRef(tabs);
  const previousRefreshKeyRef = useRef(refreshKey);

  useEffect(() => {
    activePathRef.current = activePath;
  }, [activePath]);

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  const activeTab = tabs.find((tab) => tab.path === activePath) ?? null;
  const isDirty = activeTab ? activeTab.content !== activeTab.savedContent : false;
  const editorExtensions = useMemo(
    () => [EditorView.lineWrapping, ...extensionsForPath(activeTab?.path ?? null)],
    [activeTab?.path],
  );

  async function loadFile(root: string, path: string, signal: AbortSignal) {
    const url = new URL("/api/files/content", window.location.origin);
    url.searchParams.set("workspaceRoot", root);
    url.searchParams.set("path", path);

    return fetch(url, { signal })
      .then(async (response) => {
        const body: unknown = await response.json();
        if (!response.ok) {
          const parsedError = z.object({ message: z.string() }).safeParse(body);
          throw new Error(
            parsedError.success
              ? parsedError.data.message
              : "ファイルを開けませんでした",
          );
        }
        return fileContentResponseSchema.parse(body);
      });
  }

  useEffect(() => {
    if (!workspaceRoot) {
      setTabs([]);
      setActivePath(null);
    }
  }, [workspaceRoot]);

  useEffect(() => {
    if (!workspaceRoot || !selectedPath) {
      return;
    }

    const existingTab = tabsRef.current.find((tab) => tab.path === selectedPath);
    setActivePath(selectedPath);

    if (existingTab) {
      return;
    }

    const abortController = new AbortController();
    const pathToOpen = selectedPath;

    setTabs((currentTabs) => {
      if (currentTabs.some((tab) => tab.path === pathToOpen)) {
        return currentTabs;
      }
      return [
        ...currentTabs,
        {
          content: "",
          errorMessage: null,
          isLoading: true,
          path: pathToOpen,
          savedContent: "",
        },
      ];
    });

    loadFile(workspaceRoot, pathToOpen, abortController.signal)
      .then((body) => {
        setTabs((currentTabs) =>
          currentTabs.map((tab) =>
            tab.path === pathToOpen
              ? {
                  content: body.content,
                  errorMessage: null,
                  isLoading: false,
                  path: body.path,
                  savedContent: body.content,
                }
              : tab,
          ),
        );
        setActivePath(body.path);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setTabs((currentTabs) =>
          currentTabs.map((tab) =>
            tab.path === pathToOpen
              ? {
                  ...tab,
                  content: "",
                  errorMessage:
                    error instanceof Error ? error.message : "ファイルを開けませんでした",
                  isLoading: false,
                  savedContent: "",
                }
              : tab,
          ),
        );
      });

    return () => abortController.abort();
  }, [selectedPath, workspaceRoot]);

  useEffect(() => {
    if (previousRefreshKeyRef.current === refreshKey) {
      return;
    }

    previousRefreshKeyRef.current = refreshKey;

    if (!workspaceRoot) {
      return;
    }

    const pathToRefresh = selectedPath ?? activePathRef.current;
    if (!pathToRefresh) {
      return;
    }

    const abortController = new AbortController();
    activateTab(pathToRefresh);
    setTabs((currentTabs) => {
      if (currentTabs.some((tab) => tab.path === pathToRefresh)) {
        return currentTabs.map((tab) =>
          tab.path === pathToRefresh
            ? { ...tab, errorMessage: null, isLoading: true }
            : tab,
        );
      }
      return [
        ...currentTabs,
        {
          content: "",
          errorMessage: null,
          isLoading: true,
          path: pathToRefresh,
          savedContent: "",
        },
      ];
    });

    loadFile(workspaceRoot, pathToRefresh, abortController.signal)
      .then((body) => {
        setTabs((currentTabs) =>
          currentTabs.map((tab) =>
            tab.path === pathToRefresh
              ? {
                  content: body.content,
                  errorMessage: null,
                  isLoading: false,
                  path: body.path,
                  savedContent: body.content,
                }
              : tab,
          ),
        );
        activateTab(body.path);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setTabs((currentTabs) =>
          currentTabs.map((tab) =>
            tab.path === pathToRefresh
              ? {
                  ...tab,
                  errorMessage:
                    error instanceof Error ? error.message : "ファイルを開けませんでした",
                  isLoading: false,
                }
              : tab,
          ),
        );
      });

    return () => abortController.abort();
  }, [onActivePathChange, refreshKey, selectedPath, workspaceRoot]);

  useEffect(() => {
    onDirtyStateChange?.(activeTab?.path ?? null, isDirty);
  }, [activeTab?.path, isDirty, onDirtyStateChange]);

  function activateTab(path: string | null) {
    setActivePath(path);
    onActivePathChange?.(path);
  }

  function updateActiveContent(nextContent: string) {
    if (!activeTab) {
      return;
    }

    setTabs((currentTabs) =>
      currentTabs.map((tab) =>
        tab.path === activeTab.path ? { ...tab, content: nextContent } : tab,
      ),
    );
  }

  function closeTab(path: string) {
    const currentTabs = tabsRef.current;
    const tab = currentTabs.find((currentTab) => currentTab.path === path);
    if (!tab) {
      return;
    }

    if (tab.content !== tab.savedContent) {
      const shouldDiscard = window.confirm(
        `${path} には未保存の変更があります。破棄して閉じますか？`,
      );
      if (!shouldDiscard) {
        return;
      }
    }

    const closingIndex = currentTabs.findIndex((currentTab) => currentTab.path === path);
    const nextTabs = currentTabs.filter((currentTab) => currentTab.path !== path);
    setTabs(nextTabs);

    if (path === activePath) {
      const nextActiveTab = nextTabs[Math.max(0, closingIndex - 1)] ?? nextTabs[0] ?? null;
      activateTab(nextActiveTab?.path ?? null);
    }
  }

  async function saveFile() {
    if (!workspaceRoot || !activeTab) {
      return;
    }

    setIsSaving(true);
    const pathToSave = activeTab.path;
    const contentToSave = activeTab.content;
    setTabs((currentTabs) =>
      currentTabs.map((tab) =>
        tab.path === pathToSave ? { ...tab, errorMessage: null } : tab,
      ),
    );

    try {
      const response = await fetch("/api/files/content", {
        body: JSON.stringify({
          content: contentToSave,
          path: pathToSave,
          workspaceRoot,
        }),
        headers: { "content-type": "application/json" },
        method: "PUT",
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const parsedError = z.object({ message: z.string() }).safeParse(body);
        throw new Error(
          parsedError.success
            ? parsedError.data.message
            : "ファイルを保存できませんでした",
        );
      }
      const parsedBody = fileContentResponseSchema.parse(body);
      setTabs((currentTabs) =>
        currentTabs.map((tab) =>
          tab.path === pathToSave
            ? {
                ...tab,
                content: parsedBody.content,
                errorMessage: null,
                path: parsedBody.path,
                savedContent: parsedBody.content,
              }
            : tab,
        ),
      );
      setActivePath(parsedBody.path);
    } catch (error) {
      setTabs((currentTabs) =>
        currentTabs.map((tab) =>
          tab.path === pathToSave
            ? {
                ...tab,
                errorMessage:
                  error instanceof Error ? error.message : "ファイルを保存できませんでした",
              }
            : tab,
        ),
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="pane editor-pane" aria-label="テキストエディター">
      <div className="editor-tabs" role="tablist" aria-label="開いているファイル">
        {tabs.length > 0 ? (
          tabs.map((tab) => {
            const tabIsDirty = tab.content !== tab.savedContent;
            return (
              <div className="editor-tab-item" key={tab.path}>
                <button
                  type="button"
                  className="editor-tab"
                  role="tab"
                  aria-label={`${tab.path}${tabIsDirty ? " 未保存" : ""}`}
                  aria-selected={tab.path === activePath}
                  onClick={() => activateTab(tab.path)}
                >
                  <span aria-hidden="true">=</span>
                  <strong>{tab.path}</strong>
                  {tabIsDirty ? <span className="dirty-dot">未保存</span> : null}
                </button>
                <button
                  type="button"
                  className="tab-close-button"
                  aria-label={`${tab.path} を閉じる`}
                  onClick={() => closeTab(tab.path)}
                >
                  ×
                </button>
              </div>
            );
          })
        ) : (
          <div className="editor-tab editor-tab-placeholder" aria-current="page">
            <span aria-hidden="true">=</span>
            <strong>ファイル未選択</strong>
          </div>
        )}
      </div>
      <div className="editor-toolbar">
        <span className="opened-path">UTF-8</span>
        <span className="opened-path">Ln 1, Col 1</span>
        <span className="opened-path">Plain Text</span>
        <button
          type="button"
          className="secondary-action"
          disabled={!activeTab || !isDirty || isSaving}
          onClick={saveFile}
        >
          {isSaving ? "保存中..." : "保存"}
        </button>
      </div>
      {activeTab?.isLoading ? <p className="pane-empty">読み込み中...</p> : null}
      {activeTab?.errorMessage ? (
        <div className="pane-error" role="alert">
          {activeTab.errorMessage}
        </div>
      ) : null}
      {activeTab ? (
        <div className="editor-surface">
          <CodeMirror
            value={activeTab.content}
            minHeight="100%"
            basicSetup={{
              foldGutter: true,
              lineNumbers: true,
            }}
            extensions={editorExtensions}
            onChange={updateActiveContent}
          />
        </div>
      ) : (
        <div className="editor-surface editor-placeholder" role="textbox" aria-readonly="true">
          ワークスペースを選択し、テキストファイルを開くとここで編集できます。
        </div>
      )}
      <div className="editor-status-bar">
        <span>Ln 1, Col 1</span>
        <span>Spaces: 2</span>
        <span>{isDirty ? "Unsaved" : "Saved"}</span>
      </div>
    </section>
  );
}
