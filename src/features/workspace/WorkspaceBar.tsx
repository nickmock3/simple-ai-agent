import { useState } from "react";
import {
  workspaceSelectErrorSchema,
  workspaceSelectSuccessSchema,
} from "./workspaceSchemas";

type WorkspaceBarProps = {
  workspaceRoot: string | null;
  onWorkspaceSelected(workspaceRoot: string): void;
};

function getWorkspaceName(workspaceRoot: string | null) {
  if (!workspaceRoot) {
    return "simple-ai-agent";
  }
  return workspaceRoot.split("/").filter(Boolean).at(-1) ?? workspaceRoot;
}

export function WorkspaceBar({
  workspaceRoot,
  onWorkspaceSelected,
}: WorkspaceBarProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);

  async function selectWorkspace() {
    setIsSelecting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/workspace/select", { method: "POST" });
      const body: unknown = await response.json();

      if (!response.ok) {
        const parsedError = workspaceSelectErrorSchema.safeParse(body);
        throw new Error(
          parsedError.success
            ? parsedError.data.message
            : "ワークスペース選択に失敗しました",
        );
      }

      const parsedBody = workspaceSelectSuccessSchema.parse(body);
      onWorkspaceSelected(parsedBody.workspaceRoot);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "ワークスペース選択に失敗しました",
      );
    } finally {
      setIsSelecting(false);
    }
  }

  return (
    <header className="workspace-bar">
      <div className="workspace-brand-mark" aria-hidden="true" />
      <div className="workspace-summary">
        <h1>{getWorkspaceName(workspaceRoot)}</h1>
        <p className="workspace-status">
          {workspaceRoot ? workspaceRoot : "未選択"}
        </p>
        {!workspaceRoot ? (
          <p className="workspace-empty">ワークスペースを選択してください。</p>
        ) : null}
        {errorMessage ? (
          <div className="workspace-error" role="alert">
            {errorMessage}
          </div>
        ) : null}
        {errorMessage ? (
          <label className="manual-workspace-field">
            <span>フォールバック用パス入力</span>
            <input
              aria-label="フォールバック用パス入力"
              placeholder="/Users/ryo/project"
              type="text"
            />
          </label>
        ) : null}
      </div>
      <div className="workspace-actions">
        <span className="save-indicator" aria-label="保存状態">
          Saved
        </span>
        <button
          type="button"
          className="icon-action"
          aria-label="ペイン表示を切り替え"
        >
          ||
        </button>
        <button type="button" className="icon-action" aria-label="表示設定">
          *
        </button>
      </div>
      <button
        type="button"
        className="primary-action workspace-open-action"
        disabled={isSelecting}
        onClick={selectWorkspace}
      >
        {isSelecting ? "選択中..." : "ワークスペースを開く"}
      </button>
    </header>
  );
}
