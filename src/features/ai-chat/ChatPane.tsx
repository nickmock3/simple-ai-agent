import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  conversationListResponseSchema,
  type Conversation,
} from "./conversationSchemas";

type ChatPaneProps = {
  dirtyPaths?: string[];
  onAppliedEdit?: (path: string) => void;
  workspaceRoot: string | null;
};

async function fetchConversations(workspaceRoot: string) {
  const url = new URL("/api/conversations", window.location.origin);
  url.searchParams.set("workspaceRoot", workspaceRoot);
  const response = await fetch(`${url.pathname}${url.search}`);
  if (!response.ok) {
    throw new Error("会話履歴の読み込みに失敗しました。");
  }
  return conversationListResponseSchema.parse(await response.json());
}

async function createNewConversation(workspaceRoot: string): Promise<Conversation> {
  const response = await fetch("/api/conversations", {
    body: JSON.stringify({ workspaceRoot }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  if (!response.ok) {
    throw new Error("新規会話の作成に失敗しました。");
  }
  return (await response.json()).conversation;
}

async function sendChatMessage(
  workspaceRoot: string,
  conversationId: string | undefined,
  content: string,
): Promise<Conversation> {
  const response = await fetch("/api/chat/messages", {
    body: JSON.stringify({
      content,
      conversationId,
      workspaceRoot,
    }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.message === "string" ? body.message : "AI応答の生成に失敗しました。");
  }
  return (await response.json()).conversation;
}

async function touchConversation(workspaceRoot: string, conversationId: string) {
  await fetch("/api/conversations", {
    body: JSON.stringify({
      action: "touch",
      conversationId,
      workspaceRoot,
    }),
    headers: { "content-type": "application/json" },
    method: "PATCH",
  });
}

export function ChatPane({
  dirtyPaths = [],
  onAppliedEdit,
  workspaceRoot,
}: ChatPaneProps) {
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setActiveConversation(null);
    setConversations([]);
    setError(null);

    if (!workspaceRoot) {
      return;
    }

    setIsLoading(true);
    fetchConversations(workspaceRoot)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setActiveConversation(result.activeConversation);
        setConversations(result.conversations);
        setError(
          result.errors.length > 0
            ? `読み込めない履歴があります: ${result.errors.map((item) => item.fileName).join(", ")}`
            : null,
        );
      })
      .catch((nextError: unknown) => {
        if (!cancelled) {
          setError(nextError instanceof Error ? nextError.message : "会話履歴の読み込みに失敗しました。");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [workspaceRoot]);

  const statusLabel = useMemo(() => {
    if (!workspaceRoot) {
      return "待機中";
    }
    if (isLoading) {
      return "読み込み中";
    }
    return activeConversation ? "履歴あり" : "履歴なし";
  }, [activeConversation, isLoading, workspaceRoot]);

  async function handleCreateConversation() {
    if (!workspaceRoot) {
      return;
    }
    setError(null);
    const conversation = await createNewConversation(workspaceRoot);
    setActiveConversation(conversation);
    setConversations((current) => [conversation, ...current]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceRoot || !draft.trim()) {
      return;
    }

    setError(null);
    setIsLoading(true);
    const content = draft.trim();
    setDraft("");
    try {
      const updated = await sendChatMessage(workspaceRoot, activeConversation?.id, content);
      setActiveConversation(updated);
      setConversations((current) => [
        updated,
        ...current.filter((item) => item.id !== updated.id),
      ]);
    } catch (nextError) {
      setDraft(content);
      setError(nextError instanceof Error ? nextError.message : "AI応答の生成に失敗しました。");
    } finally {
      setIsLoading(false);
    }
  }

  async function updateEditProposal(action: "applyEditProposal" | "rejectEditProposal", proposalId: string) {
    if (!workspaceRoot || !activeConversation) {
      return;
    }

    setError(null);
    const response = await fetch("/api/conversations", {
      body: JSON.stringify({
        action,
        conversationId: activeConversation.id,
        ...(action === "applyEditProposal" ? { dirtyPaths } : {}),
        proposalId,
        workspaceRoot,
      }),
      headers: { "content-type": "application/json" },
      method: "PATCH",
    });
    const body = await response.json();
    if (!response.ok) {
      const message = typeof body?.message === "string" ? body.message : "編集案の更新に失敗しました。";
      setError(message);
      return;
    }

    const nextConversation = body.conversation as Conversation;
    const previousProposal = activeConversation.editProposals.find((proposal) => proposal.id === proposalId);
    const nextProposal = nextConversation.editProposals.find((proposal) => proposal.id === proposalId);
    setActiveConversation(nextConversation);
    setConversations((current) => [
      nextConversation,
      ...current.filter((item) => item.id !== nextConversation.id),
    ]);

    if (
      action === "applyEditProposal" &&
      nextProposal?.status === "applied" &&
      previousProposal
    ) {
      onAppliedEdit?.(previousProposal.path);
      return;
    }

    if (action === "applyEditProposal" && nextProposal?.status === "conflict") {
      setError("編集案が競合しました。ファイルを再読み込みして確認してください。");
    }
  }

  const dirtyPathSet = new Set(dirtyPaths);

  return (
    <aside className="pane chat-pane" aria-label="AIチャット">
      <div className="pane-heading">
        <h2>AI Chat</h2>
        <div className="pane-heading-actions">
          <span>{statusLabel}</span>
          <span aria-hidden="true">...</span>
        </div>
      </div>
      <div className="conversation-toolbar">
        <select
          aria-label="会話を選択"
          disabled={!workspaceRoot || conversations.length === 0}
          onChange={(event) => {
            const conversation =
              conversations.find((item) => item.id === event.target.value) ?? null;
            setActiveConversation(conversation);
            if (workspaceRoot && conversation) {
              void touchConversation(workspaceRoot, conversation.id);
            }
          }}
          value={activeConversation?.id ?? ""}
        >
          <option value="">会話なし</option>
          {conversations.map((conversation) => (
            <option key={conversation.id} value={conversation.id}>
              {conversation.title}
            </option>
          ))}
        </select>
        <button
          className="secondary-action"
          disabled={!workspaceRoot || isLoading}
          onClick={handleCreateConversation}
          type="button"
          aria-label="新規会話"
        >
          New Chat +
        </button>
      </div>
      {error ? (
        <p className="pane-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="chat-scroll-area">
        <div className="message-list" aria-label="会話履歴">
          {activeConversation && activeConversation.messages.length > 0 ? (
            activeConversation.messages.map((message) => (
              <article className={`${message.role}-message`} key={message.id}>
                {message.content}
              </article>
            ))
          ) : (
            <article className="assistant-message">
              ワークスペースを開いた後、ファイル調査、ripgrep検索、編集案の作成をAIに依頼できます。
            </article>
          )}
        </div>
        {activeConversation?.editProposals.length ? (
          <div className="edit-proposal-list" aria-label="編集案">
            {activeConversation.editProposals.map((proposal) => {
              const isTargetDirty = dirtyPathSet.has(proposal.path);
              const canApply = proposal.status === "pending" && !isTargetDirty;
              return (
                <article className="edit-proposal" key={proposal.id}>
                  <div className="edit-proposal-heading">
                    <h3>{proposal.title}</h3>
                    <span className={`edit-proposal-status is-${proposal.status}`}>
                      {proposal.status}
                    </span>
                  </div>
                  <pre>{proposal.diff}</pre>
                  {isTargetDirty ? (
                    <p className="pane-warning">保存または破棄してからApplyしてください。</p>
                  ) : null}
                  <div className="edit-proposal-actions">
                    <button
                      className="secondary-action"
                      disabled={!canApply}
                      onClick={() => void updateEditProposal("applyEditProposal", proposal.id)}
                      type="button"
                    >
                      Apply
                    </button>
                    <button
                      className="secondary-action"
                      disabled={proposal.status !== "pending"}
                      onClick={() => void updateEditProposal("rejectEditProposal", proposal.id)}
                      type="button"
                    >
                      Reject
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}
      </div>
      <form className="chat-form" onSubmit={handleSubmit}>
        <textarea
          disabled={!workspaceRoot}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="ワークスペースについて質問"
          value={draft}
        />
        <div className="chat-form-footer">
          <span>⌘↵ to send</span>
          <button type="button" className="tool-action" disabled={!workspaceRoot}>
            Tools
          </button>
        </div>
        <button
          className="send-action"
          disabled={!workspaceRoot || isLoading || draft.trim() === ""}
          type="submit"
          aria-label="送信"
        >
          &gt;
        </button>
      </form>
      <div className="chat-disclaimer">
        <span>AI の回答は必ずしも正しいとは限りません。</span>
        <span>gpt-4o</span>
      </div>
    </aside>
  );
}
