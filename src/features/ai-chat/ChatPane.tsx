import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  FaCheckCircle,
  FaCircleNotch,
  FaExclamationTriangle,
  FaHistory,
  FaPlus,
  FaTimes,
} from "react-icons/fa";
import ReactMarkdown from "react-markdown";
import {
  conversationListResponseSchema,
  conversationSchema,
  type AgentPlan,
  type Conversation,
  type EditProposal,
} from "./conversationSchemas";
import type { ToolActivitySummary } from "./toolActivity";
import {
  modelSelectionFromValue,
  modelSelectionValue,
  type LlmProviderChoice,
  type SelectedModel,
} from "../settings/settingsStorage";

export type AppliedEditProposal = Pick<EditProposal, "operation" | "path">;

type ChatPaneProps = {
  appendedTextRequest?: { id: number; text: string } | null;
  dirtyPaths?: string[];
  llmProviders?: LlmProviderChoice[];
  modelSelection?: SelectedModel | null;
  onAppliedEdit?: (proposal: AppliedEditProposal) => void;
  onModelSelectionChange?: (modelSelection: SelectedModel | null) => void;
  paneLayoutResetControl?: ReactNode;
  workspaceRoot: string | null;
};

type AgentRunState = "idle" | "running" | "failed";

const TOOL_COMPLETION_FEEDBACK_DURATION_MS = 1400;

function toolActivityStatusLabel(status: ToolActivitySummary["status"]) {
  if (status === "running") {
    return "実行中";
  }
  if (status === "completed") {
    return "完了";
  }
  return "失敗";
}

function toolActivityStatusIcon(status: ToolActivitySummary["status"]) {
  if (status === "running") {
    return <FaCircleNotch className="tool-activity-status-icon" aria-hidden="true" />;
  }
  if (status === "completed") {
    return <FaCheckCircle className="tool-activity-status-icon" aria-hidden="true" />;
  }
  return <FaExclamationTriangle className="tool-activity-status-icon" aria-hidden="true" />;
}

function MessageMarkdown({ content }: { content: string }) {
  return (
    <div className="message-markdown">
      <ReactMarkdown
        components={{
          a: ({ children, ...props }) => (
            <a {...props} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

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
  modelSelection: SelectedModel | null,
  options?: {
    onTextDelta?: (text: string) => void;
    onPlanUpdate?: (plan: Pick<AgentPlan, "items">) => void;
    onToolActivity?: (activity: ToolActivitySummary) => void;
  },
): Promise<Conversation> {
  const response = await fetch("/api/chat/messages", {
    body: JSON.stringify({
      content,
      conversationId,
      ...(modelSelection ? { modelSelection } : {}),
      workspaceRoot,
    }),
    headers: { accept: "application/x-ndjson", "content-type": "application/json" },
    method: "POST",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.message === "string" ? body.message : "AI応答の生成に失敗しました。");
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/x-ndjson") && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let conversation: Conversation | null = null;

    const consumeLine = (line: string) => {
      if (!line) {
        return;
      }

      const parsed = JSON.parse(line) as
        | { activity: ToolActivitySummary; type: "tool-activity" }
        | { conversation: Conversation; type: "conversation" }
        | { plan: Pick<AgentPlan, "items">; type: "plan-update" }
        | { message?: string; text?: string; type: "error" | "text-delta" };

      if (parsed.type === "tool-activity") {
        options?.onToolActivity?.(parsed.activity);
        return;
      }

      if (parsed.type === "text-delta") {
        if (typeof parsed.text === "string") {
          options?.onTextDelta?.(parsed.text);
        }
        return;
      }

      if (parsed.type === "plan-update") {
        options?.onPlanUpdate?.(parsed.plan);
        return;
      }

      if (parsed.type === "conversation") {
        conversation = conversationSchema.parse(parsed.conversation);
        return;
      }

      throw new Error(typeof parsed.message === "string" ? parsed.message : "AI応答の生成に失敗しました。");
    };

    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });

      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex >= 0) {
        const line = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);
        consumeLine(line);
        newlineIndex = buffer.indexOf("\n");
      }

      if (done) {
        const remainder = buffer.trim();
        if (remainder) {
          consumeLine(remainder);
        }
        break;
      }
    }

    if (!conversation) {
      throw new Error("AI応答の生成に失敗しました。");
    }

    return conversation;
  }

  return conversationSchema.parse((await response.json()).conversation);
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
  appendedTextRequest,
  dirtyPaths = [],
  llmProviders = [],
  modelSelection = null,
  onAppliedEdit,
  onModelSelectionChange,
  paneLayoutResetControl,
  workspaceRoot,
}: ChatPaneProps) {
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [agentRunState, setAgentRunState] = useState<AgentRunState>("idle");
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [streamAssistantContent, setStreamAssistantContent] = useState("");
  const [streamPlan, setStreamPlan] = useState<Pick<AgentPlan, "items"> | null>(null);
  const [streamToolActivities, setStreamToolActivities] = useState<ToolActivitySummary[]>([]);
  const [completedToolFeedbackIds, setCompletedToolFeedbackIds] = useState<Set<string>>(() => new Set());
  const completionFeedbackTimers = useRef(new Map<string, number>());
  const historyDialogRef = useRef<HTMLDivElement | null>(null);
  const historyTriggerRef = useRef<HTMLButtonElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const streamToolActivityStatuses = useRef(new Map<string, ToolActivitySummary["status"]>());

  function clearCompletionFeedback() {
    completionFeedbackTimers.current.forEach((timerId) => window.clearTimeout(timerId));
    completionFeedbackTimers.current.clear();
    streamToolActivityStatuses.current.clear();
    setCompletedToolFeedbackIds(new Set());
  }

  function showCompletionFeedback(toolCallId: string) {
    window.clearTimeout(completionFeedbackTimers.current.get(toolCallId));
    setCompletedToolFeedbackIds((current) => {
      const next = new Set(current);
      next.add(toolCallId);
      return next;
    });
    const timerId = window.setTimeout(() => {
      completionFeedbackTimers.current.delete(toolCallId);
      setCompletedToolFeedbackIds((current) => {
        if (!current.has(toolCallId)) {
          return current;
        }
        const next = new Set(current);
        next.delete(toolCallId);
        return next;
      });
    }, TOOL_COMPLETION_FEEDBACK_DURATION_MS);
    completionFeedbackTimers.current.set(toolCallId, timerId);
  }

  useEffect(() => {
    return () => {
      completionFeedbackTimers.current.forEach((timerId) => window.clearTimeout(timerId));
      completionFeedbackTimers.current.clear();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setActiveConversation(null);
    setConversations([]);
    setStreamAssistantContent("");
    setStreamPlan(null);
    setStreamToolActivities([]);
    clearCompletionFeedback();
    setError(null);
    setAgentRunState("idle");
    setIsHistoryOpen(false);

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

  useEffect(() => {
    if (!appendedTextRequest?.text) {
      return;
    }

    setDraft((current) => current ? `${current}\n${appendedTextRequest.text}` : appendedTextRequest.text);
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }, [appendedTextRequest]);

  useEffect(() => {
    if (!isHistoryOpen) {
      return;
    }

    historyDialogRef.current?.focus();
  }, [isHistoryOpen]);

  const statusLabel = useMemo(() => {
    if (!workspaceRoot) {
      return "待機中";
    }
    if (agentRunState === "running") {
      return "実行中";
    }
    if (agentRunState === "failed") {
      return "失敗";
    }
    if (isLoading) {
      return "読み込み中";
    }
    return activeConversation ? "履歴あり" : "履歴なし";
  }, [activeConversation, agentRunState, isLoading, workspaceRoot]);

  async function handleCreateConversation() {
    if (!workspaceRoot) {
      return;
    }
    setError(null);
    setAgentRunState("idle");
    setStreamAssistantContent("");
    setStreamPlan(null);
    setStreamToolActivities([]);
    clearCompletionFeedback();
    const conversation = await createNewConversation(workspaceRoot);
    setActiveConversation(conversation);
    setConversations((current) => [conversation, ...current]);
  }

  function closeHistoryDialog(options?: { restoreFocus?: boolean }) {
    setIsHistoryOpen(false);
    if (options?.restoreFocus !== false) {
      window.setTimeout(() => historyTriggerRef.current?.focus(), 0);
    }
  }

  function handleHistoryDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeHistoryDialog();
    }
  }

  function handleSelectConversation(conversation: Conversation) {
    setStreamAssistantContent("");
    setStreamPlan(null);
    setStreamToolActivities([]);
    clearCompletionFeedback();
    setActiveConversation(conversation);
    closeHistoryDialog({ restoreFocus: false });
    if (workspaceRoot) {
      void touchConversation(workspaceRoot, conversation.id);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceRoot || !draft.trim()) {
      return;
    }

    setError(null);
    setAgentRunState("running");
    setIsLoading(true);
    const content = draft.trim();
    setDraft("");
    setStreamAssistantContent("");
    setStreamPlan(null);
    setStreamToolActivities([]);
    clearCompletionFeedback();
    try {
      const updated = await sendChatMessage(
        workspaceRoot,
        activeConversation?.id,
        content,
        modelSelection,
        {
          onTextDelta: (text) => {
            setStreamAssistantContent((current) => `${current}${text}`);
          },
          onPlanUpdate: (plan) => {
            setStreamPlan(plan);
          },
          onToolActivity: (activity) => {
            const previousStatus = streamToolActivityStatuses.current.get(activity.toolCallId);
            streamToolActivityStatuses.current.set(activity.toolCallId, activity.status);
            if (previousStatus === "running" && activity.status === "completed") {
              showCompletionFeedback(activity.toolCallId);
            }
            setStreamToolActivities((current) => {
              const index = current.findIndex((item) => item.toolCallId === activity.toolCallId);
              if (index === -1) {
                return [...current, activity];
              }

              const next = [...current];
              next[index] = activity;
              return next;
            });
          },
        },
      );
      setActiveConversation(updated);
      setConversations((current) => [
        updated,
        ...current.filter((item) => item.id !== updated.id),
      ]);
      setAgentRunState("idle");
      setStreamAssistantContent("");
      setStreamPlan(null);
      setStreamToolActivities([]);
      clearCompletionFeedback();
    } catch (nextError) {
      setDraft(content);
      setAgentRunState("failed");
      setStreamAssistantContent("");
      setStreamPlan(null);
      setStreamToolActivities([]);
      clearCompletionFeedback();
      setError(nextError instanceof Error ? nextError.message : "AI応答の生成に失敗しました。");
    } finally {
      setIsLoading(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || (!event.metaKey && !event.ctrlKey)) {
      return;
    }

    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  function handleComposerDragOver(event: DragEvent<HTMLTextAreaElement>) {
    if (event.dataTransfer.types.includes("text/plain")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  }

  function handleComposerDrop(event: DragEvent<HTMLTextAreaElement>) {
    const droppedText = event.dataTransfer.getData("text/plain");
    if (!droppedText) {
      return;
    }

    event.preventDefault();

    const textarea = event.currentTarget;
    const selectionStart = textarea.selectionStart ?? draft.length;
    const selectionEnd = textarea.selectionEnd ?? selectionStart;
    const nextDraft = `${draft.slice(0, selectionStart)}${droppedText}${draft.slice(selectionEnd)}`;
    const nextCaretPosition = selectionStart + droppedText.length;

    setDraft(nextDraft);
    window.requestAnimationFrame(() => {
      composerRef.current?.setSelectionRange(nextCaretPosition, nextCaretPosition);
      composerRef.current?.focus();
    });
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
      onAppliedEdit?.({
        operation: previousProposal.operation,
        path: previousProposal.path,
      });
      return;
    }

    if (action === "applyEditProposal" && nextProposal?.status === "conflict") {
      setError("編集案が競合しました。ファイルを再読み込みして確認してください。");
    }
  }

  const dirtyPathSet = new Set(dirtyPaths);
  function toolActivityKey(activity: ToolActivitySummary | Conversation["toolActivities"][number]) {
    return "id" in activity ? activity.id : activity.toolCallId;
  }
  function persistedToolActivitiesForMessage(messageId: string) {
    let lastAssistantMessageId: string | undefined;
    for (const message of activeConversation?.messages ?? []) {
      if (message.role === "assistant") {
        lastAssistantMessageId = message.id;
      }
    }
    return (
      activeConversation?.toolActivities.filter(
        (activity) =>
          activity.assistantMessageId === messageId ||
          (!activity.assistantMessageId && messageId === lastAssistantMessageId),
      ) ?? []
    );
  }
  function lastAssistantMessageId() {
    let messageId: string | undefined;
    for (const message of activeConversation?.messages ?? []) {
      if (message.role === "assistant") {
        messageId = message.id;
      }
    }
    return messageId;
  }
  function editProposalsForMessage(messageId: string) {
    const fallbackMessageId = lastAssistantMessageId();
    return (
      activeConversation?.editProposals.filter(
        (proposal) =>
          proposal.assistantMessageId === messageId ||
          (!proposal.assistantMessageId && messageId === fallbackMessageId),
      ) ?? []
    );
  }
  function plansForMessage(messageId: string) {
    const fallbackMessageId = lastAssistantMessageId();
    return (
      (activeConversation?.plans ?? []).filter(
        (plan) =>
          plan.assistantMessageId === messageId ||
          (!plan.assistantMessageId && messageId === fallbackMessageId),
      ) ?? []
    );
  }
  function renderPlan(plan: Pick<AgentPlan, "items"> | null | undefined) {
    if (!plan || plan.items.length === 0) {
      return null;
    }

    return (
      <section className="agent-plan" role="group" aria-label="Plan">
        <div className="agent-plan-heading">
          <h3>Plan</h3>
        </div>
        <ol className="agent-plan-items">
          {plan.items.map((item) => (
            <li className={`plan-item is-${item.status}`} key={item.id}>
              <span className={`plan-item-status is-${item.status}`}>{item.status}</span>
              <div className="plan-item-body">
                <span className="plan-item-title">{item.title}</span>
                {item.detail ? <p>{item.detail}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  function renderPlans(plans: AgentPlan[]) {
    if (plans.length === 0) {
      return null;
    }

    return <div className="message-plans">{plans.map((plan) => <div key={plan.id}>{renderPlan(plan)}</div>)}</div>;
  }
  function renderToolActivities(
    activities: Array<ToolActivitySummary | Conversation["toolActivities"][number]>,
    feedbackToolCallIds?: Set<string>,
  ) {
    if (activities.length === 0) {
      return null;
    }

    return (
      <div className="message-tool-activities">
        {activities.map((activity) => {
          const hasCompletionFeedback =
            activity.status === "completed" && feedbackToolCallIds?.has(activity.toolCallId) === true;
          return (
            <section
              className={`tool-activity is-${activity.status}${hasCompletionFeedback ? " has-completion-feedback" : ""}`}
              key={toolActivityKey(activity)}
            >
              <div className="tool-activity-heading">
                <h3>{activity.label}</h3>
                {activity.status === "completed" && activity.detail ? <p>{activity.detail}</p> : null}
                <span
                  aria-label={`${activity.toolName} ${toolActivityStatusLabel(activity.status)}`}
                  className={`tool-activity-status is-${activity.status}`}
                >
                  {toolActivityStatusIcon(activity.status)}
                  {activity.status === "completed" ? null : activity.status}
                </span>
              </div>
              {activity.status !== "completed" && activity.detail ? <p>{activity.detail}</p> : null}
            </section>
          );
        })}
      </div>
    );
  }
  function renderEditProposals(proposals: EditProposal[]) {
    if (proposals.length === 0) {
      return null;
    }

    return (
      <div className="message-edit-proposals">
        {proposals.map((proposal) => {
          const isTargetDirty = dirtyPathSet.has(proposal.path);
          const isPending = proposal.status === "pending";
          const canApply = isPending && !isTargetDirty;
          return (
            <section className={`edit-proposal is-${proposal.status}`} key={proposal.id}>
              <div className="edit-proposal-heading">
                <h3>{proposal.title}</h3>
                <span className={`edit-proposal-status is-${proposal.status}`}>
                  {proposal.status}
                </span>
              </div>
              {isPending ? (
                <>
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
                      onClick={() => void updateEditProposal("rejectEditProposal", proposal.id)}
                      type="button"
                    >
                      Reject
                    </button>
                  </div>
                </>
              ) : null}
            </section>
          );
        })}
      </div>
    );
  }
  const orphanEditProposals =
    activeConversation && lastAssistantMessageId() === undefined ? activeConversation.editProposals : [];
  const shouldShowAgentRunningMessage = agentRunState === "running";
  const unavailableModels = llmProviders.flatMap((provider) =>
    provider.models
      .filter((model) => !model.available && model.unavailableReason)
      .map((model) => ({
        id: `${provider.id}:${model.id}`,
        reason: model.unavailableReason,
      })),
  );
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
        <span className="conversation-current-title">
          {activeConversation?.title ?? "会話なし"}
        </span>
        {paneLayoutResetControl}
        <button
          aria-label="会話履歴を開く"
          className="icon-action"
          disabled={!workspaceRoot || isLoading}
          onClick={() => setIsHistoryOpen(true)}
          ref={historyTriggerRef}
          type="button"
        >
          <FaHistory aria-hidden="true" />
        </button>
        <button
          className="icon-action"
          disabled={!workspaceRoot || isLoading}
          onClick={handleCreateConversation}
          type="button"
          aria-label="新規会話"
        >
          <FaPlus aria-hidden="true" />
        </button>
      </div>
      {isHistoryOpen ? (
        <div className="conversation-history-backdrop" onMouseDown={() => closeHistoryDialog()}>
          <div
            aria-label="会話履歴"
            aria-modal="true"
            className="conversation-history-dialog"
            onKeyDown={handleHistoryDialogKeyDown}
            onMouseDown={(event) => event.stopPropagation()}
            ref={historyDialogRef}
            role="dialog"
            tabIndex={-1}
          >
            <div className="conversation-history-heading">
              <h3>会話履歴</h3>
              <button
                aria-label="会話履歴を閉じる"
                className="icon-action"
                onClick={() => closeHistoryDialog()}
                type="button"
              >
                <FaTimes aria-hidden="true" />
              </button>
            </div>
            <div className="conversation-history-list">
              {conversations.length > 0 ? (
                conversations.map((conversation) => (
                  <button
                    aria-current={conversation.id === activeConversation?.id ? "true" : undefined}
                    className="conversation-history-item"
                    key={conversation.id}
                    onClick={() => handleSelectConversation(conversation)}
                    type="button"
                  >
                    <span>{conversation.title}</span>
                  </button>
                ))
              ) : (
                <p className="conversation-history-empty">会話履歴はありません。</p>
              )}
            </div>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="pane-error" role="alert">
          <FaExclamationTriangle aria-hidden="true" />
          {error}
        </p>
      ) : null}
      <div className="chat-scroll-area">
        <div className="message-list" aria-label="会話履歴">
          {activeConversation && activeConversation.messages.length > 0 ? (
            activeConversation.messages.map((message) => (
              <article className={`${message.role}-message`} key={message.id}>
                {message.content ? <MessageMarkdown content={message.content} /> : null}
                {message.role === "assistant"
                  ? (
                      <>
                        {renderToolActivities(persistedToolActivitiesForMessage(message.id))}
                        {renderPlans(plansForMessage(message.id))}
                        {renderEditProposals(editProposalsForMessage(message.id))}
                      </>
                    )
                  : null}
              </article>
            ))
          ) : (
            <article className="assistant-message">
              ワークスペースを開いた後、ファイル調査、ripgrep検索、編集案の作成をAIに依頼できます。
            </article>
          )}
          {shouldShowAgentRunningMessage ? (
            <article className="assistant-message is-generating" aria-live="polite">
              <div className="agent-run-status" role="status" aria-label="AI応答生成中">
                <FaCircleNotch className="agent-run-status-icon" aria-hidden="true" />
                <span>AIが応答を生成中</span>
              </div>
              {streamAssistantContent ? <MessageMarkdown content={streamAssistantContent} /> : null}
              {renderPlan(streamPlan)}
              {renderToolActivities(streamToolActivities, completedToolFeedbackIds)}
            </article>
          ) : null}
          {orphanEditProposals.length ? (
            <article className="assistant-message">
              {renderEditProposals(orphanEditProposals)}
            </article>
          ) : null}
        </div>
      </div>
      <form className="chat-form" onSubmit={handleSubmit}>
        <textarea
          disabled={!workspaceRoot}
          onChange={(event) => setDraft(event.target.value)}
          onDragOver={handleComposerDragOver}
          onDrop={handleComposerDrop}
          onKeyDown={handleComposerKeyDown}
          placeholder="ワークスペースについて質問"
          ref={composerRef}
          value={draft}
        />
        <div className="chat-form-footer">
          <label className="chat-model-selector">
            <span>チャットLLMモデル</span>
            <select
              aria-label="チャットLLMモデル"
              disabled={!workspaceRoot || llmProviders.length === 0}
              onChange={(event) => {
                onModelSelectionChange?.(modelSelectionFromValue(event.target.value));
              }}
              value={modelSelectionValue(modelSelection)}
            >
              {llmProviders.length === 0 ? (
                <option value="">
                  {modelSelection ? `${modelSelection.providerId}/${modelSelection.modelId}` : "モデル未選択"}
                </option>
              ) : null}
              {llmProviders.map((provider) => (
                <optgroup key={provider.id} label={provider.displayName}>
                  {provider.models.map((model) => (
                    <option
                      disabled={!model.available}
                      key={`${provider.id}:${model.id}`}
                      value={`${provider.id}:${model.id}`}
                    >
                      {provider.displayName} / {model.displayName}
                      {!model.available ? " (利用不可)" : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button
            className="send-action"
            disabled={!workspaceRoot || isLoading || draft.trim() === ""}
            type="submit"
            aria-label="送信"
          >
            <span className="send-action-icon" aria-hidden="true" />
          </button>
        </div>
        {unavailableModels.length > 0 ? (
          <div className="model-unavailable-reasons chat-model-unavailable-reasons" aria-label="利用できないモデル">
            {unavailableModels.map((item) => (
              <p key={item.id}>{item.reason}</p>
            ))}
          </div>
        ) : null}
      </form>
      <div className="chat-disclaimer">
        <span>{modelSelection ? `${modelSelection.providerId}/${modelSelection.modelId}` : "モデル未選択"}</span>
      </div>
    </aside>
  );
}
