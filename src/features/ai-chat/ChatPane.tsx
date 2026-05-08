export function ChatPane() {
  return (
    <aside className="pane chat-pane" aria-label="AIチャット">
      <div className="pane-heading">
        <h2>AIチャット</h2>
        <span>待機中</span>
      </div>
      <div className="message-list" aria-label="会話の仮表示">
        <article className="assistant-message">
          ワークスペースを開いた後、ファイル調査、ripgrep検索、編集案の作成をAIに依頼できます。
        </article>
      </div>
      <form className="chat-form">
        <textarea placeholder="ワークスペースについて質問" disabled />
        <button type="submit" disabled>
          送信
        </button>
      </form>
    </aside>
  );
}
