import { ChatPane } from "../features/ai-chat/ChatPane";
import { EditorPane } from "../features/editor/EditorPane";
import { FileTreePane } from "../features/file-tree/FileTreePane";
import { WorkspaceBar } from "../features/workspace/WorkspaceBar";

export function App() {
  return (
    <main className="app-shell" aria-label="Simple AI Agent">
      <WorkspaceBar />
      <section className="three-pane-layout" aria-label="Editor workspace">
        <FileTreePane />
        <EditorPane />
        <ChatPane />
      </section>
    </main>
  );
}
