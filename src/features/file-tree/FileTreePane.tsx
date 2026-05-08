const placeholderFiles = [
  "specs/simple-ai-agent-mvp.md",
  "src/features/editor/EditorPane.tsx",
  "src/features/ai-chat/ChatPane.tsx",
];

export function FileTreePane() {
  return (
    <aside className="pane file-tree-pane" aria-label="ファイルツリー">
      <div className="pane-heading">
        <h2>ファイル</h2>
        <span>0/100</span>
      </div>
      <label className="filter-field">
        <span>ファイルを絞り込む</span>
        <input type="search" placeholder="名前で絞り込み" disabled />
      </label>
      <ul className="file-list" aria-label="ファイルツリーの仮表示">
        {placeholderFiles.map((file) => (
          <li key={file}>{file}</li>
        ))}
      </ul>
    </aside>
  );
}
