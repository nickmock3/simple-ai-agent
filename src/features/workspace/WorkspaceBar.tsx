import { useState } from "react";
import {
  workspaceSelectErrorSchema,
  workspaceSelectSuccessSchema,
  workspaceTemplateSuccessSchema,
} from "./workspaceSchemas";

type WorkspaceBarProps = {
  onTemplateApplied?(): void;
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
  onTemplateApplied,
  workspaceRoot,
  onWorkspaceSelected,
}: WorkspaceBarProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [templateMessage, setTemplateMessage] = useState<string | null>(null);
  const [isApplyingTemplate, setIsApplyingTemplate] = useState(false);
  const [isSelecting, setIsSelecting] = useState(false);

  async function selectWorkspace() {
    setIsSelecting(true);
    setErrorMessage(null);
    setTemplateMessage(null);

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

  async function applyTemplate() {
    if (!workspaceRoot) {
      return;
    }

    setIsApplyingTemplate(true);
    setErrorMessage(null);
    setTemplateMessage(null);

    try {
      const response = await fetch("/api/workspace/template", {
        body: JSON.stringify({ workspaceRoot }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const body: unknown = await response.json();

      if (!response.ok) {
        const parsedError = workspaceSelectErrorSchema.safeParse(body);
        throw new Error(
          parsedError.success
            ? parsedError.data.message
            : "テンプレート適用に失敗しました",
        );
      }

      const parsedBody = workspaceTemplateSuccessSchema.parse(body);
      setTemplateMessage(
        `テンプレートを適用しました: ${parsedBody.createdFiles.length}ファイル / ${parsedBody.createdDirectories.length}ディレクトリ`,
      );
      onTemplateApplied?.();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "テンプレート適用に失敗しました",
      );
    } finally {
      setIsApplyingTemplate(false);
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
        {templateMessage ? (
          <div className="workspace-template-status" role="status">
            {templateMessage}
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
      <button
        type="button"
        className="secondary-action workspace-template-action"
        disabled={!workspaceRoot || isApplyingTemplate}
        onClick={applyTemplate}
      >
        {isApplyingTemplate ? "適用中..." : "テンプレートを適用"}
      </button>
    </header>
  );
}
