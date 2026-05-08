export function ChatPane() {
  return (
    <aside className="pane chat-pane" aria-label="AI chat">
      <div className="pane-heading">
        <h2>AI Chat</h2>
        <span>Idle</span>
      </div>
      <div className="message-list" aria-label="Conversation placeholder">
        <article className="assistant-message">
          Ask the agent to inspect files, search with ripgrep, or prepare an
          edit proposal after a workspace is open.
        </article>
      </div>
      <form className="chat-form">
        <textarea placeholder="Ask about the workspace" disabled />
        <button type="submit" disabled>
          Send
        </button>
      </form>
    </aside>
  );
}
