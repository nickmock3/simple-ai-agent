import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { FiEdit3, FiFolder, FiSettings } from "react-icons/fi";
import { FaUndo } from "react-icons/fa";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ChatPane, type AppliedEditProposal } from "../features/ai-chat/ChatPane";
import { EditorPane } from "../features/editor/EditorPane";
import { FileTreePane } from "../features/file-tree/FileTreePane";
import { SettingsPage } from "../features/settings/SettingsPage";
import {
  llmSecretListResponseSchema,
  llmProviderListResponseSchema,
  normalizeUserSettings,
  readUserSettings,
  writeUserSettings,
  type LlmSecretStatus,
  type LlmProviderChoice,
  type UserSettings,
} from "../features/settings/settingsStorage";
import { WorkspaceBar } from "../features/workspace/WorkspaceBar";
import { workspaceSelectSuccessSchema } from "../features/workspace/workspaceSchemas";

const LAST_WORKSPACE_ROOT_KEY = "simple-ai-agent:last-workspace-root";
const DEFAULT_CENTER_PANE_WIDTH = 720;
const DEFAULT_RIGHT_PANE_WIDTH = 340;
const MIN_LEFT_PANE_WIDTH = 250;
const MIN_CENTER_PANE_WIDTH = 560;
const MIN_RIGHT_PANE_WIDTH = 300;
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

type AppContextValue = {
  dirtyPaths: string[];
  editorRefreshKey: number;
  fileTreeRefreshKey: number;
  handleAppliedEdit: (proposal: AppliedEditProposal) => void;
  handleDirtyStateChange: (path: string | null, isDirty: boolean) => void;
  handleFileOperation: (
    operation:
      | { kind: "directory" | "file"; operation: "create"; path: string }
      | { operation: "delete"; path: string }
      | { newPath: string; operation: "rename"; path: string },
  ) => void;
  handleResetPaneWidths: () => void;
  handleResizeStart: (event: ReactPointerEvent<HTMLDivElement>) => void;
  handleSendEditorSelectionToChat: (text: string) => void;
  isPaneResizeDragging: boolean;
  layoutRef: MutableRefObject<HTMLElement | null>;
  llmProviders: LlmProviderChoice[];
  llmSecretErrors: Record<string, string>;
  llmSecrets: LlmSecretStatus[];
  refreshLlmSecrets: () => Promise<void>;
  refreshLlmSettings: () => Promise<void>;
  handleDeleteLlmSecret: (providerId: string) => Promise<void>;
  handleSaveLlmSecret: (providerId: string, apiKey: string) => Promise<void>;
  paneWidths: ResizedPaneWidths | null;
  selectedPath: string | null;
  setSelectedPath: (path: string | null) => void;
  setDirtyPaths: Dispatch<SetStateAction<string[]>>;
  setSettings: Dispatch<SetStateAction<UserSettings>>;
  settings: UserSettings;
  settingsError: string | null;
  threePaneLayoutStyle: CSSProperties | undefined;
  workspaceRoot: string | null;
  chatAppendRequest: { id: number; text: string } | null;
};

const AppContext = createContext<AppContextValue | null>(null);

export function useAppContext() {
  const value = useContext(AppContext);

  if (!value) {
    throw new Error("useAppContext must be used inside App.");
  }

  return value;
}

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
  const [settings, setSettings] = useState<UserSettings>(() => readUserSettings());
  const [llmProviders, setLlmProviders] = useState<LlmProviderChoice[]>([]);
  const [llmSecrets, setLlmSecrets] = useState<LlmSecretStatus[]>([]);
  const [llmSecretErrors, setLlmSecretErrors] = useState<Record<string, string>>({});
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [dirtyPaths, setDirtyPaths] = useState<string[]>([]);
  const [editorRefreshKey, setEditorRefreshKey] = useState(0);
  const [fileTreeRefreshKey, setFileTreeRefreshKey] = useState(0);
  const [chatAppendRequest, setChatAppendRequest] = useState<{ id: number; text: string } | null>(null);
  const [paneWidths, setPaneWidths] = useState<ResizedPaneWidths | null>(null);
  const [isPaneResizeDragging, setIsPaneResizeDragging] = useState(false);
  const chatAppendRequestIdRef = useRef(0);
  const layoutRef = useRef<HTMLElement | null>(null);
  const resizeDragStateRef = useRef<ResizeDragState | null>(null);

  useEffect(() => {
    writeUserSettings(settings);
  }, [settings]);

  const refreshLlmProviders = useCallback(async () => {
    const response = await fetch("/api/llm/providers");
    if (!response.ok) {
      throw new Error("LLMモデル一覧の読み込みに失敗しました。");
    }
    const providers = llmProviderListResponseSchema.parse(await response.json()).providers;
    setLlmProviders(providers);
    setSettings((current) => normalizeUserSettings(current, providers));
  }, []);

  const refreshLlmSecrets = useCallback(async () => {
    const response = await fetch("/api/llm/secrets");
    if (!response.ok) {
      throw new Error("LLM APIキー設定状態の読み込みに失敗しました。");
    }
    setLlmSecrets(llmSecretListResponseSchema.parse(await response.json()).providers);
  }, []);

  const refreshLlmSettings = useCallback(async () => {
    await Promise.all([refreshLlmProviders(), refreshLlmSecrets()]);
  }, [refreshLlmProviders, refreshLlmSecrets]);

  useEffect(() => {
    let cancelled = false;
    setLlmProviders([]);
    setLlmSecrets([]);
    setSettingsError(null);

    if (!workspaceRoot) {
      setSettings((current) => normalizeUserSettings(current, []));
      return;
    }

    refreshLlmProviders()
      .then(() => {
        if (cancelled) {
          return;
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSettingsError(error instanceof Error ? error.message : "LLM設定の読み込みに失敗しました。");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [refreshLlmProviders, workspaceRoot]);

  const handleSaveLlmSecret = useCallback(
    async (providerId: string, apiKey: string) => {
      setLlmSecretErrors((current) => ({ ...current, [providerId]: "" }));
      const response = await fetch(`/api/llm/secrets/${providerId}`, {
        body: JSON.stringify({ apiKey }),
        headers: { "Content-Type": "application/json" },
        method: "PUT",
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        const message = body?.message ?? "LLM APIキーの保存に失敗しました。";
        setLlmSecretErrors((current) => ({ ...current, [providerId]: message }));
        throw new Error(message);
      }

      await refreshLlmSettings();
    },
    [refreshLlmSettings],
  );

  const handleDeleteLlmSecret = useCallback(
    async (providerId: string) => {
      setLlmSecretErrors((current) => ({ ...current, [providerId]: "" }));
      const response = await fetch(`/api/llm/secrets/${providerId}`, { method: "DELETE" });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        const message = body?.message ?? "LLM APIキーの削除に失敗しました。";
        setLlmSecretErrors((current) => ({ ...current, [providerId]: message }));
        throw new Error(message);
      }

      await refreshLlmSettings();
    },
    [refreshLlmSettings],
  );

  useEffect(() => {
    if (!settings.restoreLastWorkspace) {
      return;
    }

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
  }, [settings.restoreLastWorkspace]);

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
    setIsPaneResizeDragging(false);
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
      setIsPaneResizeDragging(true);

      window.addEventListener("pointermove", handleResizeMove);
      window.addEventListener("pointerup", handleResizeEnd);
      window.addEventListener("pointercancel", handleResizeEnd);
    },
    [handleResizeEnd, handleResizeMove, paneWidths],
  );

  const handleResetPaneWidths = useCallback(() => {
    resizeDragStateRef.current = null;
    setIsPaneResizeDragging(false);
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
        gridTemplateColumns: `minmax(${MIN_LEFT_PANE_WIDTH}px, calc(100% - ${paneWidths.center}px - ${paneWidths.right}px - 1px)) ${paneWidths.center}px 1px ${paneWidths.right}px`,
      }
    : undefined;

  return (
    <AppContext.Provider
      value={{
        chatAppendRequest,
        dirtyPaths,
        editorRefreshKey,
        fileTreeRefreshKey,
        handleAppliedEdit,
        handleDirtyStateChange,
        handleFileOperation,
        handleResetPaneWidths,
        handleResizeStart,
        handleSendEditorSelectionToChat,
        isPaneResizeDragging,
        layoutRef,
        llmProviders,
        llmSecretErrors,
        llmSecrets,
        refreshLlmSecrets,
        paneWidths,
        refreshLlmSettings,
        handleDeleteLlmSecret,
        handleSaveLlmSecret,
        selectedPath,
        setDirtyPaths,
        setSelectedPath,
        setSettings,
        settings,
        settingsError,
        threePaneLayoutStyle,
        workspaceRoot,
      }}
    >
      <AppShell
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
    </AppContext.Provider>
  );
}

type AppShellProps = {
  onTemplateApplied: () => void;
  onWorkspaceSelected: (workspaceRoot: string) => void;
  workspaceRoot: string | null;
};

function AppShell({ onTemplateApplied, onWorkspaceSelected, workspaceRoot }: AppShellProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const showWorkspaceBar = pathname === "/editor";

  return (
    <main className="app-shell" aria-label="シンプルAIエージェント">
      <nav className="app-sidebar" aria-label="画面切り替え">
        <Link
          className="app-sidebar-button"
          aria-label="エディット画面"
          title="エディット画面"
          to="/editor"
          activeProps={{ "aria-current": "page" }}
        >
          <FiEdit3 aria-hidden="true" focusable="false" />
          <span>エディット画面</span>
        </Link>
        <Link
          className="app-sidebar-button"
          aria-label="テンプレート管理"
          title="テンプレート管理"
          to="/templates"
          activeProps={{ "aria-current": "page" }}
        >
          <FiFolder aria-hidden="true" focusable="false" />
          <span>テンプレート管理</span>
        </Link>
        <Link
          className="app-sidebar-button"
          aria-label="設定ページ"
          data-sidebar-placement="bottom"
          title="設定ページ"
          to="/settings"
          activeProps={{ "aria-current": "page" }}
        >
          <FiSettings aria-hidden="true" data-icon="settings-gear" focusable="false" />
          <span>設定ページ</span>
        </Link>
      </nav>
      <div className="app-main-area">
        {showWorkspaceBar ? (
          <WorkspaceBar
            workspaceRoot={workspaceRoot}
            onTemplateApplied={onTemplateApplied}
            onWorkspaceSelected={onWorkspaceSelected}
          />
        ) : null}
        <div className="app-view-stack">
          <Outlet />
        </div>
      </div>
    </main>
  );
}

export function EditorRoutePage() {
  const {
    chatAppendRequest,
    dirtyPaths,
    editorRefreshKey,
    fileTreeRefreshKey,
    handleAppliedEdit,
    handleDirtyStateChange,
    handleFileOperation,
    handleResetPaneWidths,
    handleResizeStart,
    handleSendEditorSelectionToChat,
    isPaneResizeDragging,
    layoutRef,
    llmProviders,
    paneWidths,
    selectedPath,
    setDirtyPaths,
    setSelectedPath,
    setSettings,
    settings,
    threePaneLayoutStyle,
    workspaceRoot,
  } = useAppContext();

  return (
    <section
      ref={layoutRef}
      className="three-pane-layout"
      aria-label="エディターワークスペース"
      {...(threePaneLayoutStyle ? { style: threePaneLayoutStyle } : {})}
    >
      <div className="pane-resize-control" data-dragging={isPaneResizeDragging ? "true" : undefined}>
        <div
          aria-label="中央ペインとAIチャットの幅を調整"
          aria-orientation="vertical"
          className="pane-resize-handle"
          role="separator"
          onPointerDown={handleResizeStart}
        />
      </div>
      <FileTreePane
        dirtyPaths={dirtyPaths}
        onFileOperation={handleFileOperation}
        refreshKey={fileTreeRefreshKey}
        showNoisyDirectories={settings.showNoisyDirectories}
        workspaceRoot={workspaceRoot}
        selectedPath={selectedPath}
        onFileSelected={(path) => {
          setSelectedPath(path);
          setDirtyPaths([]);
        }}
      />
      <EditorPane
        wrapLines={settings.wrapEditorLines}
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
        llmProviders={llmProviders}
        modelSelection={settings.modelSelection}
        onAppliedEdit={handleAppliedEdit}
        onModelSelectionChange={(modelSelection) => setSettings((current) => ({ ...current, modelSelection }))}
        paneLayoutResetControl={
          paneWidths ? (
            <button
              type="button"
              className="icon-action pane-layout-reset-button"
              aria-label="中央ペインとAIチャットの幅をリセット"
              title="中央ペインとAIチャットの幅をリセット"
              onClick={handleResetPaneWidths}
            >
              <FaUndo aria-hidden="true" focusable="false" />
            </button>
          ) : null
        }
        workspaceRoot={workspaceRoot}
      />
    </section>
  );
}

export function SettingsRoutePage() {
  const {
    handleDeleteLlmSecret,
    handleSaveLlmSecret,
    llmProviders,
    llmSecretErrors,
    llmSecrets,
    refreshLlmSecrets,
    setSettings,
    settings,
    settingsError,
    workspaceRoot,
  } = useAppContext();

  useEffect(() => {
    if (workspaceRoot === null) {
      return;
    }

    refreshLlmSecrets().catch((error: unknown) => {
      // Secret status is secondary to the settings page; provider/model settings remain usable.
      console.error(error);
    });
  }, [refreshLlmSecrets, workspaceRoot]);

  return (
    <SettingsPage
      errorMessage={settingsError}
      isWorkspaceOpen={workspaceRoot !== null}
      llmProviders={llmProviders}
      llmSecretErrors={llmSecretErrors}
      llmSecrets={llmSecrets}
      onDeleteLlmSecret={handleDeleteLlmSecret}
      onSaveLlmSecret={handleSaveLlmSecret}
      onSettingsChange={setSettings}
      settings={settings}
    />
  );
}
