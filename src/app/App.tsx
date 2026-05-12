import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ChatPane, type AppliedEditProposal } from "../features/ai-chat/ChatPane";
import { EditorPane } from "../features/editor/EditorPane";
import { FileTreePane } from "../features/file-tree/FileTreePane";
import { WorkspaceBar } from "../features/workspace/WorkspaceBar";
import { workspaceSelectSuccessSchema } from "../features/workspace/workspaceSchemas";

const LAST_WORKSPACE_ROOT_KEY = "simple-ai-agent:last-workspace-root";
const DEFAULT_CENTER_PANE_WIDTH = 570;
const DEFAULT_RIGHT_PANE_WIDTH = 360;
const MIN_LEFT_PANE_WIDTH = 250;
const MIN_CENTER_PANE_WIDTH = 520;
const MIN_RIGHT_PANE_WIDTH = 260;
const GRID_GAP_WIDTH = 1;

type ResizedPaneWidths = {
  center: number;
  right: number;
};

type ResizeDragState = {
  layoutWidth: number;
  startCenterWidth: number;
  startClientX: number;
  startRightWidth: number;
};

function readStoredWorkspaceRoot(): string | null {
  try {
    return window.localStorage.getItem(LAST_WORKSPACE_ROOT_KEY);
  } catch {
    return null;
  }
}

function writeStoredWorkspaceRoot(workspaceRoot: string) {
  try {
    window.localStorage.setItem(LAST_WORKSPACE_ROOT_KEY, workspaceRoot);
  } catch {
    // Ignore storage failures and keep the app usable.
  }
}

function clearStoredWorkspaceRoot() {
  try {
    window.localStorage.removeItem(LAST_WORKSPACE_ROOT_KEY);
  } catch {
    // Ignore storage failures and keep the app usable.
  }
}

export function App() {
  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [dirtyPaths, setDirtyPaths] = useState<string[]>([]);
  const [editorRefreshKey, setEditorRefreshKey] = useState(0);
  const [fileTreeRefreshKey, setFileTreeRefreshKey] = useState(0);
  const [chatAppendRequest, setChatAppendRequest] = useState<{ id: number; text: string } | null>(null);
  const [paneWidths, setPaneWidths] = useState<ResizedPaneWidths | null>(null);
  const chatAppendRequestIdRef = useRef(0);
  const layoutRef = useRef<HTMLElement | null>(null);
  const resizeDragStateRef = useRef<ResizeDragState | null>(null);

  useEffect(() => {
    const storedWorkspaceRoot = readStoredWorkspaceRoot();

    if (!storedWorkspaceRoot) {
      return;
    }

    let isActive = true;

    async function restoreWorkspace() {
      try {
        const response = await fetch("/api/workspace/validate", {
          body: JSON.stringify({ workspaceRoot: storedWorkspaceRoot }),
          headers: {
            "Content-Type": "application/json",
          },
          method: "POST",
        });
        const body: unknown = await response.json();
        const parsedBody = workspaceSelectSuccessSchema.safeParse(body);

        if (!response.ok || !parsedBody.success) {
          throw new Error("Workspace validation failed");
        }

        if (readStoredWorkspaceRoot() !== storedWorkspaceRoot) {
          return;
        }

        if (!isActive) {
          return;
        }

        setWorkspaceRoot(parsedBody.data.workspaceRoot);
        writeStoredWorkspaceRoot(parsedBody.data.workspaceRoot);
      } catch {
        if (readStoredWorkspaceRoot() !== storedWorkspaceRoot) {
          return;
        }

        if (!isActive) {
          return;
        }

        clearStoredWorkspaceRoot();
      }
    }

    void restoreWorkspace();

    return () => {
      isActive = false;
    };
  }, []);

  const handleDirtyStateChange = useCallback((path: string | null, isDirty: boolean) => {
    setDirtyPaths(path && isDirty ? [path] : []);
  }, []);

  const handleSendEditorSelectionToChat = useCallback((text: string) => {
    chatAppendRequestIdRef.current += 1;
    setChatAppendRequest({ id: chatAppendRequestIdRef.current, text });
  }, []);

  const handleAppliedEdit = useCallback(
    (proposal: AppliedEditProposal) => {
      if (proposal.operation === "create" || proposal.operation === "createDirectory") {
        setFileTreeRefreshKey((current) => current + 1);
      }

      if (proposal.path === selectedPath) {
        setEditorRefreshKey((current) => current + 1);
      }
    },
    [selectedPath],
  );

  const handleFileOperation = useCallback(
    (operation:
      | { kind: "directory" | "file"; operation: "create"; path: string }
      | { operation: "delete"; path: string }
      | { newPath: string; operation: "rename"; path: string }) => {
      if (!selectedPath) {
        return;
      }

      if (operation.operation === "delete") {
        if (selectedPath === operation.path || selectedPath.startsWith(`${operation.path}/`)) {
          setSelectedPath(null);
          setDirtyPaths([]);
        }
        return;
      }

      if (operation.operation === "rename") {
        if (selectedPath === operation.path) {
          setSelectedPath(operation.newPath);
          setDirtyPaths([]);
          return;
        }

        if (selectedPath.startsWith(`${operation.path}/`)) {
          setSelectedPath(`${operation.newPath}/${selectedPath.slice(operation.path.length + 1)}`);
          setDirtyPaths([]);
        }
      }
    },
    [selectedPath],
  );

  const handleResizeMove = useCallback((event: PointerEvent) => {
    const dragState = resizeDragStateRef.current;
    if (!dragState) {
      return;
    }

    const delta = event.clientX - dragState.startClientX;
    const maxCenterWidth = Math.max(
      MIN_CENTER_PANE_WIDTH,
      dragState.layoutWidth - MIN_LEFT_PANE_WIDTH - MIN_RIGHT_PANE_WIDTH - GRID_GAP_WIDTH * 2,
    );
    const maxRightWidth = Math.max(
      MIN_RIGHT_PANE_WIDTH,
      dragState.layoutWidth - MIN_LEFT_PANE_WIDTH - MIN_CENTER_PANE_WIDTH - GRID_GAP_WIDTH * 2,
    );

    const nextCenterWidth = Math.min(
      maxCenterWidth,
      Math.max(MIN_CENTER_PANE_WIDTH, dragState.startCenterWidth + delta),
    );
    const nextRightWidth = Math.min(
      maxRightWidth,
      Math.max(MIN_RIGHT_PANE_WIDTH, dragState.startRightWidth - delta),
    );

    setPaneWidths({
      center: Math.round(nextCenterWidth),
      right: Math.round(nextRightWidth),
    });
  }, []);

  const handleResizeEnd = useCallback(() => {
    resizeDragStateRef.current = null;
    window.removeEventListener("pointermove", handleResizeMove);
    window.removeEventListener("pointerup", handleResizeEnd);
    window.removeEventListener("pointercancel", handleResizeEnd);
  }, [handleResizeMove]);

  const handleResizeStart = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }

      const layoutElement = layoutRef.current;
      if (!layoutElement) {
        return;
      }

      event.preventDefault();

      const layoutRect = layoutElement.getBoundingClientRect();
      const editorPane = layoutElement.querySelector('[aria-label="テキストエディター"]');
      const chatPane = layoutElement.querySelector('[aria-label="AIチャット"]');
      const measuredEditorWidth =
        editorPane instanceof HTMLElement ? editorPane.getBoundingClientRect().width : 0;
      const measuredChatWidth =
        chatPane instanceof HTMLElement ? chatPane.getBoundingClientRect().width : 0;
      const startCenterWidth =
        paneWidths?.center ?? (measuredEditorWidth > 0 ? measuredEditorWidth : DEFAULT_CENTER_PANE_WIDTH);
      const startRightWidth =
        paneWidths?.right ?? (measuredChatWidth > 0 ? measuredChatWidth : DEFAULT_RIGHT_PANE_WIDTH);
      resizeDragStateRef.current = {
        layoutWidth: layoutRect.width,
        startCenterWidth,
        startClientX: event.clientX,
        startRightWidth,
      };

      window.addEventListener("pointermove", handleResizeMove);
      window.addEventListener("pointerup", handleResizeEnd);
      window.addEventListener("pointercancel", handleResizeEnd);
    },
    [handleResizeEnd, handleResizeMove, paneWidths],
  );

  const handleResetPaneWidths = useCallback(() => {
    resizeDragStateRef.current = null;
    window.removeEventListener("pointermove", handleResizeMove);
    window.removeEventListener("pointerup", handleResizeEnd);
    window.removeEventListener("pointercancel", handleResizeEnd);
    setPaneWidths(null);
  }, [handleResizeEnd, handleResizeMove]);

  useEffect(
    () => () => {
      window.removeEventListener("pointermove", handleResizeMove);
      window.removeEventListener("pointerup", handleResizeEnd);
      window.removeEventListener("pointercancel", handleResizeEnd);
    },
    [handleResizeEnd, handleResizeMove],
  );

  useEffect(() => {
    if (paneWidths !== null) {
      return;
    }

    layoutRef.current?.removeAttribute("style");
  }, [paneWidths]);

  const threePaneLayoutStyle: CSSProperties | undefined = paneWidths
    ? {
        gridTemplateColumns: `minmax(250px, 0.78fr) minmax(520px, ${paneWidths.center}px) 1px ${paneWidths.right}px`,
      }
    : undefined;

  return (
    <main className="app-shell" aria-label="シンプルAIエージェント">
      <WorkspaceBar
        workspaceRoot={workspaceRoot}
        onTemplateApplied={() => {
          setFileTreeRefreshKey((current) => current + 1);
        }}
        onWorkspaceSelected={(nextWorkspaceRoot) => {
          setWorkspaceRoot(nextWorkspaceRoot);
          writeStoredWorkspaceRoot(nextWorkspaceRoot);
          setSelectedPath(null);
          setDirtyPaths([]);
          setEditorRefreshKey(0);
          setFileTreeRefreshKey(0);
        }}
      />
      <section
        ref={layoutRef}
        className="three-pane-layout"
        aria-label="エディターワークスペース"
        {...(threePaneLayoutStyle ? { style: threePaneLayoutStyle } : {})}
      >
        <div className="three-pane-layout-controls">
          <button
            type="button"
            className="icon-action pane-layout-reset-button"
            aria-label="中央ペインとAIチャットの幅をリセット"
            title="中央ペインとAIチャットの幅をリセット"
            onClick={handleResetPaneWidths}
          >
            ↺
          </button>
        </div>
        <div
          aria-label="中央ペインとAIチャットの幅を調整"
          aria-orientation="vertical"
          className="pane-resize-handle"
          role="separator"
          onPointerDown={handleResizeStart}
        />
        <FileTreePane
          dirtyPaths={dirtyPaths}
          onFileOperation={handleFileOperation}
          refreshKey={fileTreeRefreshKey}
          workspaceRoot={workspaceRoot}
          selectedPath={selectedPath}
          onFileSelected={(path) => {
            setSelectedPath(path);
            setDirtyPaths([]);
          }}
        />
        <EditorPane
          onActivePathChange={setSelectedPath}
          onDirtyStateChange={handleDirtyStateChange}
          onSendSelectionToChat={handleSendEditorSelectionToChat}
          refreshKey={editorRefreshKey}
          workspaceRoot={workspaceRoot}
          selectedPath={selectedPath}
        />
        <ChatPane
          appendedTextRequest={chatAppendRequest}
          dirtyPaths={dirtyPaths}
          onAppliedEdit={handleAppliedEdit}
          workspaceRoot={workspaceRoot}
        />
      </section>
    </main>
  );
}
