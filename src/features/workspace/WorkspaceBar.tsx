import { useState } from "react";
import { z } from "zod";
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

const templateItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("directory"),
    path: z.string(),
  }),
  z.object({
    content: z.string(),
    kind: z.literal("file"),
    path: z.string(),
  }),
]);

const workspaceTemplatesResponseSchema = z.object({
  templates: z.array(
    z.object({
      id: z.string(),
      items: z.array(templateItemSchema),
      name: z.string(),
      source: z.enum(["built-in", "user"]),
    }),
  ),
});

type WorkspaceTemplateOption = z.infer<typeof workspaceTemplatesResponseSchema>["templates"][number];

export function WorkspaceBar({
  onTemplateApplied,
  workspaceRoot,
  onWorkspaceSelected,
}: WorkspaceBarProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [templateMessage, setTemplateMessage] = useState<string | null>(null);
  const [isApplyingTemplate, setIsApplyingTemplate] = useState(false);
  const [isSelecting, setIsSelecting] = useState(false);
  const [templateOptions, setTemplateOptions] = useState<WorkspaceTemplateOption[] | null>(null);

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

  async function openTemplateSelection() {
    if (!workspaceRoot) {
      return;
    }

    setIsApplyingTemplate(true);
    setErrorMessage(null);
    setTemplateMessage(null);

    try {
      const response = await fetch("/api/workspace/templates");
      const body: unknown = await response.json();

      if (!response.ok) {
        const parsedError = workspaceSelectErrorSchema.safeParse(body);
        throw new Error(
          parsedError.success
            ? parsedError.data.message
            : "テンプレート一覧の取得に失敗しました",
        );
      }

      const parsedBody = workspaceTemplatesResponseSchema.parse(body);
      setTemplateOptions(parsedBody.templates);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "テンプレート一覧の取得に失敗しました",
      );
    } finally {
      setIsApplyingTemplate(false);
    }
  }

  async function startEmptyWorkspace() {
    setTemplateOptions(null);
    setTemplateMessage("空のワークスペースとして開始しました");
    onTemplateApplied?.();
  }

  async function applyTemplate(template: WorkspaceTemplateOption) {
    if (!workspaceRoot) {
      return;
    }

    setIsApplyingTemplate(true);
    setErrorMessage(null);
    setTemplateMessage(null);

    try {
      const response = await fetch("/api/workspace/template", {
        body: JSON.stringify({ templateId: template.id, workspaceRoot }),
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
      setTemplateOptions(null);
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
              placeholder="/path/to/workspace"
              type="text"
            />
          </label>
        ) : null}
      </div>
      <div className="workspace-actions" aria-label="ワークスペース操作">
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
          onClick={openTemplateSelection}
        >
          {isApplyingTemplate ? "読み込み中..." : "テンプレートを適用"}
        </button>
      </div>
      {templateOptions ? (
        <div className="workspace-template-picker" aria-label="テンプレート選択">
          <div className="workspace-template-picker-header">
            <h2>新規ワークスペーステンプレート</h2>
            <button
              type="button"
              className="template-item-delete"
              onClick={() => setTemplateOptions(null)}
            >
              閉じる
            </button>
          </div>
          <div className="workspace-template-options">
            <button
              type="button"
              className="template-list-button"
              aria-label="空のワークスペースとして開始"
              disabled={isApplyingTemplate}
              onClick={startEmptyWorkspace}
            >
              <span className="template-list-button-main">空のワークスペースとして開始</span>
              <span className="template-list-button-meta">テンプレート項目は作成しません</span>
            </button>
            {templateOptions.map((template) => (
              <button
                type="button"
                className="template-list-button"
                aria-label={template.name}
                disabled={isApplyingTemplate}
                key={template.id}
                onClick={() => applyTemplate(template)}
              >
                <span className="template-list-button-main">{template.name}</span>
                <span className="template-list-button-meta">
                  {template.source === "built-in" ? "アプリ内定義" : "ユーザー定義"}
                </span>
                <span className="workspace-template-preview" aria-label={`${template.name}の作成予定`}>
                  {template.items.map((item) => (
                    <span key={`${item.kind}:${item.path}`}>
                      作成予定: {item.path}
                    </span>
                  ))}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </header>
  );
}
