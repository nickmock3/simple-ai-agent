import { useCallback, useState } from "react";
import { ChatPane, type AppliedEditProposal } from "../features/ai-chat/ChatPane";
import { EditorPane } from "../features/editor/EditorPane";
import { FileTreePane } from "../features/file-tree/FileTreePane";
import { WorkspaceBar } from "../features/workspace/WorkspaceBar";

export function App() {
  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [dirtyPaths, setDirtyPaths] = useState<string[]>([]);
  const [editorRefreshKey, setEditorRefreshKey] = useState(0);
  const [fileTreeRefreshKey, setFileTreeRefreshKey] = useState(0);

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
        onWorkspaceSelected={(nextWorkspaceRoot) => {
          setWorkspaceRoot(nextWorkspaceRoot);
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
