import { ChatPane } from "../features/ai-chat/ChatPane";
import { EditorPane } from "../features/editor/EditorPane";
import { FileTreePane } from "../features/file-tree/FileTreePane";
import { WorkspaceBar } from "../features/workspace/WorkspaceBar";

export function App() {
  return (
    <main className="app-shell" aria-label="シンプルAIエージェント">
      <WorkspaceBar />
      <section className="three-pane-layout" aria-label="エディターワークスペース">
        <FileTreePane />
        <EditorPane />
        <ChatPane />
      </section>
    </main>
  );
}
