import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { javascript } from "@codemirror/lang-javascript";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";

const fileContentResponseSchema = z.object({
  content: z.string(),
  path: z.string(),
});

type EditorPaneProps = {
  onDirtyStateChange?: (path: string | null, isDirty: boolean) => void;
  refreshKey?: number;
  workspaceRoot: string | null;
  selectedPath: string | null;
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
  onDirtyStateChange,
  refreshKey = 0,
  workspaceRoot,
  selectedPath,
}: EditorPaneProps) {
  const [content, setContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [openedPath, setOpenedPath] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isDirty = content !== savedContent;
  const editorExtensions = useMemo(
    () => extensionsForPath(openedPath),
    [openedPath],
  );

  useEffect(() => {
    if (!workspaceRoot || !selectedPath) {
      setContent("");
      setSavedContent("");
      setOpenedPath(null);
      setErrorMessage(null);
      return;
    }

    const abortController = new AbortController();
    const url = new URL("/api/files/content", window.location.origin);
    url.searchParams.set("workspaceRoot", workspaceRoot);
    url.searchParams.set("path", selectedPath);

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
              : "ファイルを開けませんでした",
          );
        }
        return fileContentResponseSchema.parse(body);
      })
      .then((body) => {
        setContent(body.content);
        setSavedContent(body.content);
        setOpenedPath(body.path);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setContent("");
        setSavedContent("");
        setOpenedPath(null);
        setErrorMessage(
          error instanceof Error ? error.message : "ファイルを開けませんでした",
        );
      })
      .finally(() => {
        if (!abortController.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => abortController.abort();
  }, [refreshKey, selectedPath, workspaceRoot]);

  useEffect(() => {
    onDirtyStateChange?.(openedPath, isDirty);
  }, [isDirty, onDirtyStateChange, openedPath]);

  async function saveFile() {
    if (!workspaceRoot || !openedPath) {
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/files/content", {
        body: JSON.stringify({
          content,
          path: openedPath,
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
      setContent(parsedBody.content);
      setSavedContent(parsedBody.content);
      setOpenedPath(parsedBody.path);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "ファイルを保存できませんでした",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="pane editor-pane" aria-label="テキストエディター">
      <div className="pane-heading">
        <h2>エディター</h2>
        <span>未保存の変更: {isDirty ? "あり" : "なし"}</span>
      </div>
      <div className="editor-toolbar">
        <span className="opened-path">{openedPath ?? "ファイル未選択"}</span>
        <button
          type="button"
          className="secondary-action"
          disabled={!openedPath || !isDirty || isSaving}
          onClick={saveFile}
        >
          {isSaving ? "保存中..." : "保存"}
        </button>
      </div>
      {isLoading ? <p className="pane-empty">読み込み中...</p> : null}
      {errorMessage ? (
        <div className="pane-error" role="alert">
          {errorMessage}
        </div>
      ) : null}
      {openedPath ? (
        <div className="editor-surface">
          <CodeMirror
            value={content}
            minHeight="100%"
            basicSetup={{
              foldGutter: true,
              lineNumbers: true,
            }}
            extensions={editorExtensions}
            onChange={setContent}
          />
        </div>
      ) : (
        <div className="editor-surface editor-placeholder" role="textbox" aria-readonly="true">
          ワークスペースを選択し、テキストファイルを開くとここで編集できます。
        </div>
      )}
    </section>
  );
}
