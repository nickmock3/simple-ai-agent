import { useState } from "react";
import { ChatPane } from "../features/ai-chat/ChatPane";
import { EditorPane } from "../features/editor/EditorPane";
import { FileTreePane } from "../features/file-tree/FileTreePane";
import { WorkspaceBar } from "../features/workspace/WorkspaceBar";

export function App() {
  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  return (
    <main className="app-shell" aria-label="シンプルAIエージェント">
      <WorkspaceBar
        workspaceRoot={workspaceRoot}
        onWorkspaceSelected={(nextWorkspaceRoot) => {
          setWorkspaceRoot(nextWorkspaceRoot);
          setSelectedPath(null);
        }}
      />
      <section className="three-pane-layout" aria-label="エディターワークスペース">
        <FileTreePane
          workspaceRoot={workspaceRoot}
          selectedPath={selectedPath}
          onFileSelected={setSelectedPath}
        />
        <EditorPane workspaceRoot={workspaceRoot} selectedPath={selectedPath} />
        <ChatPane workspaceRoot={workspaceRoot} />
      </section>
    </main>
  );
}
