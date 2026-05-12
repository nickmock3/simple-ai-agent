import { useCallback, useEffect, useState } from "react";
import { ChatPane, type AppliedEditProposal } from "../features/ai-chat/ChatPane";
import { EditorPane } from "../features/editor/EditorPane";
import { FileTreePane } from "../features/file-tree/FileTreePane";
import { WorkspaceBar } from "../features/workspace/WorkspaceBar";
import { workspaceSelectSuccessSchema } from "../features/workspace/workspaceSchemas";

const LAST_WORKSPACE_ROOT_KEY = "simple-ai-agent:last-workspace-root";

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
      <section className="three-pane-layout" aria-label="エディターワークスペース">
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
          refreshKey={editorRefreshKey}
          workspaceRoot={workspaceRoot}
          selectedPath={selectedPath}
        />
        <ChatPane dirtyPaths={dirtyPaths} onAppliedEdit={handleAppliedEdit} workspaceRoot={workspaceRoot} />
      </section>
    </main>
  );
}
