const placeholderFiles = [
  "specs/simple-ai-agent-mvp.md",
  "src/features/editor/EditorPane.tsx",
  "src/features/ai-chat/ChatPane.tsx",
];

export function FileTreePane() {
  return (
    <aside className="pane file-tree-pane" aria-label="File tree">
      <div className="pane-heading">
        <h2>Files</h2>
        <span>0/100</span>
      </div>
      <label className="filter-field">
        <span>Filter files</span>
        <input type="search" placeholder="Filter by name" disabled />
      </label>
      <ul className="file-list" aria-label="Planned file tree placeholder">
        {placeholderFiles.map((file) => (
          <li key={file}>{file}</li>
        ))}
      </ul>
    </aside>
  );
}
