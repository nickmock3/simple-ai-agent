export function EditorPane() {
  return (
    <section className="pane editor-pane" aria-label="Text editor">
      <div className="pane-heading">
        <h2>Editor</h2>
        <span>Unsaved changes: none</span>
      </div>
      <div className="editor-surface" role="textbox" aria-readonly="true">
        Select a workspace and open a text file to edit it here.
      </div>
    </section>
  );
}
