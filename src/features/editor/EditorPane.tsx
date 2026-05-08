export function EditorPane() {
  return (
    <section className="pane editor-pane" aria-label="テキストエディター">
      <div className="pane-heading">
        <h2>エディター</h2>
        <span>未保存の変更: なし</span>
      </div>
      <div className="editor-surface" role="textbox" aria-readonly="true">
        ワークスペースを選択し、テキストファイルを開くとここで編集できます。
      </div>
    </section>
  );
}
