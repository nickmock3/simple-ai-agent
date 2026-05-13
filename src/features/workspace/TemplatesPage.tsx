import { useEffect, useMemo, useRef, useState } from "react";
import {
  FiCheckCircle,
  FiCopy,
  FiFileText,
  FiFolder,
  FiPlus,
  FiTrash2,
} from "react-icons/fi";
import { z } from "zod";

const builtInWorkspaceTemplateId = "built-in/basic-workspace";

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

const workspaceTemplateSchema = z.object({
  id: z.string(),
  items: z.array(templateItemSchema),
  name: z.string(),
  source: z.enum(["built-in", "user"]),
});

const workspaceTemplateListResponseSchema = z.object({
  templates: z.array(workspaceTemplateSchema),
});

const workspaceTemplateSaveResponseSchema = z.object({
  template: workspaceTemplateSchema,
});

type WorkspaceTemplateSource = "built-in" | "user";
type WorkspaceTemplateItemKind = "directory" | "file";

type WorkspaceTemplateApiItem = z.infer<typeof templateItemSchema>;
type WorkspaceTemplateApiTemplate = z.infer<typeof workspaceTemplateSchema>;

type TemplateItemDraft = {
  content: string;
  id: string;
  kind: WorkspaceTemplateItemKind;
  path: string;
};

type TemplateDraft = {
  id: string;
  items: TemplateItemDraft[];
  name: string;
  source: WorkspaceTemplateSource;
};

type ValidationResult = {
  issues: string[];
  plannedDirectories: string[];
  plannedFiles: string[];
};

function templateItemKey(item: TemplateItemDraft) {
  return item.id;
}

function createItemId(index: number) {
  return `template-item-${index + 1}-${Math.random().toString(36).slice(2, 8)}`;
}

function createTemplateId(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `template-${slug || "draft"}-${Math.random().toString(36).slice(2, 10)}`;
}

function mapApiItemToDraft(item: WorkspaceTemplateApiItem, index: number): TemplateItemDraft {
  return {
    ...item,
    content: item.kind === "file" ? item.content : "",
    id: createItemId(index),
  };
}

function mapApiTemplateToDraft(template: WorkspaceTemplateApiTemplate): TemplateDraft {
  return {
    id: template.id,
    items: template.items.map(mapApiItemToDraft),
    name: template.name,
    source: template.source,
  };
}

function createBlankTemplate(name = "新規テンプレート"): TemplateDraft {
  return {
    id: createTemplateId(name),
    items: [],
    name,
    source: "user",
  };
}

function cloneTemplate(template: TemplateDraft): TemplateDraft {
  return {
    ...template,
    items: template.items.map((item, index) => ({
      ...item,
      id: createItemId(index),
    })),
  };
}

function normalizeDisplayPath(value: string): string {
  return value.replaceAll("\\", "/").trim().replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
}

function normalizeTemplatePath(value: string): string {
  const trimmed = value.trim().replaceAll("\\", "/");

  if (!trimmed) {
    throw new Error("パスは空にできません。");
  }

  if (trimmed.startsWith("/")) {
    throw new Error("パスはワークスペース相対で入力してください。");
  }

  const normalized = trimmed.replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
  const segments = normalized.split("/").filter(Boolean);
  if (segments.length === 0) {
    throw new Error("パスは空にできません。");
  }

  if (segments.some((segment) => segment === "." || segment === ".." || segment.startsWith("."))) {
    throw new Error("`.`から始まるセグメントは使えません。");
  }

  return segments.join("/");
}

function validateTemplate(template: TemplateDraft): ValidationResult {
  const issues: string[] = [];
  const plannedDirectories = new Set<string>();
  const plannedFiles = new Set<string>();

  if (!template.name.trim()) {
    issues.push("テンプレート名は空にできません。");
  }

  for (const item of template.items) {
    let normalizedPath: string;

    try {
      normalizedPath = normalizeTemplatePath(item.path);
    } catch (error) {
      issues.push(error instanceof Error ? error.message : "パスの検証に失敗しました。");
      continue;
    }

    const segments = normalizedPath.split("/");
    if (item.kind === "directory") {
      if (segments.length !== 1) {
        issues.push("ディレクトリは直下にだけ作成できます。");
        continue;
      }

      plannedDirectories.add(normalizedPath);
      continue;
    }

    if (segments.length > 2) {
      issues.push("ファイルは直下または一層ディレクトリ直下だけに作成できます。");
      continue;
    }

    if (item.content.includes("\u0000")) {
      issues.push("ファイル本文にNULLバイトは含められません。");
      continue;
    }

    plannedFiles.add(normalizedPath);

    const parentPath = segments.slice(0, -1).join("/");
    if (parentPath) {
      plannedDirectories.add(parentPath);
    }
  }

  return {
    issues: Array.from(new Set(issues)),
    plannedDirectories: Array.from(plannedDirectories).sort((left, right) => left.localeCompare(right)),
    plannedFiles: Array.from(plannedFiles).sort((left, right) => left.localeCompare(right)),
  };
}

function formatApiMessage(body: unknown, fallbackMessage: string) {
  const messageBody = body as { message?: unknown } | null;
  if (messageBody && typeof messageBody.message === "string") {
    return messageBody.message;
  }

  return fallbackMessage;
}

function emptyTemplateNotice(currentTemplate: TemplateDraft | null) {
  if (!currentTemplate) {
    return "テンプレートを読み込んでいます。";
  }

  if (currentTemplate.source === "built-in") {
    return "アプリ内定義テンプレートは複製してから編集してください。";
  }

  return "テンプレートを編集できます。";
}

export function TemplatesPage() {
  const [templates, setTemplates] = useState<TemplateDraft[]>([]);
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const itemSequenceRef = useRef(0);

  const currentTemplate = draft;
  const validation = useMemo(() => (currentTemplate ? validateTemplate(currentTemplate) : null), [currentTemplate]);
  const selectedTemplateId = draft?.source === "built-in" || draft?.source === "user" ? draft.id : null;

  function createDraftFromTemplate(template: TemplateDraft): TemplateDraft {
    itemSequenceRef.current = template.items.length;
    return cloneTemplate(template);
  }

  function selectTemplate(template: TemplateDraft) {
    setDraft(createDraftFromTemplate(template));
    setFeedbackMessage(null);
    setErrorMessage(null);
  }

  async function loadTemplates(options?: { selectTemplateId?: string | null }) {
    const response = await fetch("/api/workspace/templates");
    const body: unknown = await response.json();

    if (!response.ok) {
      throw new Error(formatApiMessage(body, "テンプレート一覧の読み込みに失敗しました。"));
    }

    const parsedBody = workspaceTemplateListResponseSchema.parse(body);
    const nextTemplates = parsedBody.templates.map(mapApiTemplateToDraft);
    setTemplates(nextTemplates);

    const nextSelectedId = options?.selectTemplateId ?? selectedTemplateId;
    if (nextSelectedId) {
      const nextSelectedTemplate = nextTemplates.find((template) => template.id === nextSelectedId);

      if (nextSelectedTemplate) {
        setDraft(createDraftFromTemplate(nextSelectedTemplate));
        return;
      }
    }

    const firstTemplate = nextTemplates[0];
    setDraft(firstTemplate ? createDraftFromTemplate(firstTemplate) : null);
  }

  useEffect(() => {
    let cancelled = false;

    setIsLoading(true);
    setErrorMessage(null);

    void loadTemplates()
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }

        setErrorMessage(error instanceof Error ? error.message : "テンプレート一覧の読み込みに失敗しました。");
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateCurrentTemplate(
    updater: (template: TemplateDraft) => TemplateDraft,
    options?: { resetFeedback?: boolean },
  ) {
    if (options?.resetFeedback !== false) {
      setFeedbackMessage(null);
    }
    setErrorMessage(null);
    setDraft((current) => (current ? updater(current) : current));
  }

  async function saveTemplate(template: TemplateDraft) {
    const response = await fetch(`/api/workspace/templates/${encodeURIComponent(template.id)}`, {
      body: JSON.stringify({
        items: template.items.map((item) =>
          item.kind === "directory"
            ? { kind: "directory", path: item.path }
            : { content: item.content, kind: "file", path: item.path },
        ),
        name: template.name,
      }),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    });
    const body: unknown = await response.json();

    if (!response.ok) {
      throw new Error(formatApiMessage(body, "テンプレートの保存に失敗しました。"));
    }

    const parsedBody = workspaceTemplateSaveResponseSchema.parse(body);
    const savedTemplate = mapApiTemplateToDraft(parsedBody.template);
    setDraft(createDraftFromTemplate(savedTemplate));
    await loadTemplates({ selectTemplateId: savedTemplate.id });
    setFeedbackMessage("保存しました。");
  }

  async function handleSave() {
    if (!draft || draft.source === "built-in" || (validation?.issues.length ?? 0) > 0) {
      return;
    }

    setIsSaving(true);
    setFeedbackMessage(null);
    setErrorMessage(null);

    try {
      await saveTemplate(draft);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "テンプレートの保存に失敗しました。");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!draft || draft.source !== "user") {
      return;
    }

    setIsDeleting(true);
    setFeedbackMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/workspace/templates/${encodeURIComponent(draft.id)}`, {
        method: "DELETE",
      });
      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(formatApiMessage(body, "テンプレートの削除に失敗しました。"));
      }

      await loadTemplates();
      setFeedbackMessage("削除しました。");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "テンプレートの削除に失敗しました。");
    } finally {
      setIsDeleting(false);
    }
  }

  function handleCreateTemplate() {
    setDraft(createBlankTemplate());
    itemSequenceRef.current = 0;
    setFeedbackMessage(null);
    setErrorMessage(null);
  }

  async function handleDuplicateBuiltIn() {
    if (!draft || draft.source !== "built-in") {
      return;
    }

    const duplicatedTemplate: TemplateDraft = {
      ...cloneTemplate({
        ...draft,
        id: createTemplateId(`${draft.name}-copy`),
        name: `${draft.name} の複製`,
      }),
      source: "user",
    };

    setIsSaving(true);
    setFeedbackMessage(null);
    setErrorMessage(null);

    try {
      await saveTemplate(duplicatedTemplate);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "テンプレートの複製に失敗しました。");
    } finally {
      setIsSaving(false);
    }
  }

  function handleItemKindChange(itemId: string, kind: WorkspaceTemplateItemKind) {
    updateCurrentTemplate((template) => ({
      ...template,
      items: template.items.map((item) =>
        item.id === itemId
          ? kind === "directory"
            ? { ...item, content: "", kind }
            : { ...item, kind, content: item.content ?? "" }
          : item,
      ),
    }));
  }

  function handleItemPathChange(itemId: string, path: string) {
    updateCurrentTemplate((template) => ({
      ...template,
      items: template.items.map((item) => (item.id === itemId ? { ...item, path } : item)),
    }));
  }

  function handleItemContentChange(itemId: string, content: string) {
    updateCurrentTemplate((template) => ({
      ...template,
      items: template.items.map((item) => (item.id === itemId ? { ...item, content } : item)),
    }));
  }

  function handleAddItem() {
    updateCurrentTemplate((template) => ({
      ...template,
      items: [
        ...template.items,
        {
          content: "",
          id: createItemId(template.items.length),
          kind: "directory",
          path: `new-directory-${template.items.length + 1}`,
        },
      ],
    }));
  }

  function handleDeleteItem(itemId: string) {
    updateCurrentTemplate((template) => ({
      ...template,
      items: template.items.filter((item) => item.id !== itemId),
    }));
  }

  const currentTemplatePreview = currentTemplate ? buildTemplatePreview(currentTemplate) : null;
  const validationIssues = validation?.issues ?? [];
  const canSave = Boolean(
    draft && draft.source === "user" && validationIssues.length === 0 && !isSaving && !isDeleting,
  );

  return (
    <section aria-label="テンプレート管理" className="templates-page">
      <div className="templates-page-header">
        <div>
          <h2>テンプレート管理</h2>
          <p>ワークスペースの初期構成を保存・複製・整理します。</p>
        </div>
        <button
          type="button"
          className="secondary-action"
          onClick={handleCreateTemplate}
        >
          <FiPlus aria-hidden="true" focusable="false" />
          <span>新規テンプレート</span>
        </button>
      </div>

      {errorMessage ? (
        <p className="pane-error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {feedbackMessage ? (
        <p className="template-feedback" role="status">
          {feedbackMessage}
        </p>
      ) : null}

      <div className="templates-page-body">
        <aside className="templates-list-panel" aria-label="テンプレート一覧">
          <div className="templates-list-panel-heading">
            <h3>テンプレート一覧</h3>
          </div>
          <div className="templates-list">
            {isLoading ? <p className="templates-empty">読み込み中...</p> : null}
            {!isLoading && templates.length === 0 ? (
              <p className="templates-empty">テンプレートがありません。</p>
            ) : null}
            {templates.map((template) => {
              const isSelected = selectedTemplateId === template.id;

              return (
                <button
                  aria-label={template.name}
                  aria-current={isSelected ? "page" : undefined}
                  className="template-list-button"
                  key={template.id}
                  type="button"
                  onClick={() => selectTemplate(template)}
                >
                    <span className="template-list-button-main">
                      <span>{template.name}</span>
                      {template.source === "built-in" ? (
                        <span className="template-badge">内蔵</span>
                      ) : null}
                    </span>
                  <span className="template-list-button-meta">
                    {template.items.length}項目
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="templates-editor-panel" aria-label="テンプレート編集">
          {currentTemplate ? (
            <>
              <div className="templates-editor-heading">
                <div className="templates-editor-title">
                  <h3>{currentTemplate.name}</h3>
                  {currentTemplate.source === "built-in" ? (
                    <span className="template-badge template-badge-large">アプリ内定義</span>
                  ) : null}
                </div>
                <div className="templates-editor-actions">
                  {currentTemplate.source === "built-in" ? (
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={isSaving}
                      onClick={() => {
                        void handleDuplicateBuiltIn();
                      }}
                    >
                      <FiCopy aria-hidden="true" focusable="false" />
                      <span>内蔵テンプレートを複製</span>
                    </button>
                  ) : null}
                  {currentTemplate.source === "user" ? (
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={!canSave}
                      onClick={() => {
                        void handleSave();
                      }}
                    >
                      <FiCheckCircle aria-hidden="true" focusable="false" />
                      <span>保存</span>
                    </button>
                  ) : null}
                  {currentTemplate.source === "user" ? (
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={isDeleting}
                      onClick={() => {
                        void handleDelete();
                      }}
                    >
                      <FiTrash2 aria-hidden="true" focusable="false" />
                      <span>削除</span>
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="templates-editor-grid">
                <div className="templates-form-column">
                  <label className="templates-field">
                    <span>テンプレート名</span>
                    <input
                      aria-label="テンプレート名"
                      disabled={currentTemplate.source === "built-in"}
                      onChange={(event) => {
                        updateCurrentTemplate((template) => ({ ...template, name: event.target.value }));
                      }}
                      value={currentTemplate.name}
                    />
                  </label>

                  <div className="templates-entries-toolbar">
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={currentTemplate.source === "built-in"}
                      onClick={handleAddItem}
                    >
                      <FiPlus aria-hidden="true" focusable="false" />
                      <span>項目を追加</span>
                    </button>
                    <p className="templates-helper">
                      APIキーなどの秘密情報はテンプレート本文に保存しないでください。
                    </p>
                  </div>

                  <div className="templates-entries">
                    {currentTemplate.items.length === 0 ? (
                      <p className="templates-empty">項目はまだありません。</p>
                    ) : null}

                    {currentTemplate.items.map((item, index) => {
                      const itemNumber = index + 1;
                      const isBuiltIn = currentTemplate.source === "built-in";

                      return (
                        <article className="template-item" key={templateItemKey(item)}>
                          <div className="template-item-header">
                            <label className="templates-field template-kind-field">
                              <span>種別 {itemNumber}</span>
                              <select
                                aria-label={`項目 ${itemNumber} の種類`}
                                disabled={isBuiltIn}
                                onChange={(event) => {
                                  handleItemKindChange(
                                    item.id,
                                    event.target.value as WorkspaceTemplateItemKind,
                                  );
                                }}
                                value={item.kind}
                              >
                                <option value="directory">ディレクトリ</option>
                                <option value="file">ファイル</option>
                              </select>
                            </label>
                            <button
                              type="button"
                              className="secondary-action template-item-delete"
                              disabled={isBuiltIn}
                              onClick={() => handleDeleteItem(item.id)}
                            >
                              <FiTrash2 aria-hidden="true" focusable="false" />
                              <span>{`項目 ${itemNumber} を削除`}</span>
                            </button>
                          </div>

                          {item.kind === "directory" ? (
                            <label className="templates-field">
                              <span>{`ディレクトリ ${itemNumber}`}</span>
                              <input
                                aria-label={`ディレクトリ ${itemNumber}`}
                                disabled={isBuiltIn}
                                onChange={(event) => handleItemPathChange(item.id, event.target.value)}
                                value={item.path}
                              />
                            </label>
                          ) : (
                            <>
                              <label className="templates-field">
                                <span>{`ファイルパス ${itemNumber}`}</span>
                                <input
                                  aria-label={`ファイルパス ${itemNumber}`}
                                  disabled={isBuiltIn}
                                  onChange={(event) => handleItemPathChange(item.id, event.target.value)}
                                  value={item.path}
                                />
                              </label>
                              <label className="templates-field">
                                <span>{`ファイル本文 ${itemNumber}`}</span>
                                <textarea
                                  aria-label={`ファイル本文 ${itemNumber}`}
                                  disabled={isBuiltIn}
                                  onChange={(event) => handleItemContentChange(item.id, event.target.value)}
                                  rows={5}
                                  value={item.content}
                                />
                              </label>
                            </>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>

                <aside className="templates-preview-column" aria-label="テンプレート検証">
                  <div className="templates-preview-section">
                    <h4>検証</h4>
                    {validationIssues.length === 0 ? (
                      <p className="template-validation-ok">検証OK</p>
                    ) : (
                      <div className="template-validation-errors" role="alert">
                        {validationIssues.map((issue) => (
                          <p key={issue}>{issue}</p>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="templates-preview-section">
                    <h4>作成予定ディレクトリ</h4>
                    {currentTemplatePreview?.plannedDirectories.length ? (
                      <ul className="templates-preview-list">
                        {currentTemplatePreview.plannedDirectories.map((path) => (
                          <li key={path}>
                            <FiFolder aria-hidden="true" focusable="false" />
                            <span>{path}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="templates-empty">なし</p>
                    )}
                  </div>

                  <div className="templates-preview-section">
                    <h4>作成予定ファイル</h4>
                    {currentTemplatePreview?.plannedFiles.length ? (
                      <ul className="templates-preview-list">
                        {currentTemplatePreview.plannedFiles.map((path) => (
                          <li key={path}>
                            <FiFileText aria-hidden="true" focusable="false" />
                            <span>{path}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="templates-empty">なし</p>
                    )}
                  </div>
                </aside>
              </div>
            </>
          ) : (
            <p className="templates-empty">{emptyTemplateNotice(currentTemplate)}</p>
          )}

          {validationIssues.length > 0 && currentTemplate ? (
            <p className="templates-validation-summary">テンプレートの内容を確認してください。</p>
          ) : null}
        </section>
      </div>
    </section>
  );
}

function buildTemplatePreview(template: TemplateDraft): ValidationResult {
  const plannedDirectories = new Set<string>();
  const plannedFiles = new Set<string>();

  for (const item of template.items) {
    const normalizedPath = normalizeDisplayPath(item.path);
    if (!normalizedPath) {
      continue;
    }

    if (item.kind === "directory") {
      plannedDirectories.add(normalizedPath);
      continue;
    }

    plannedFiles.add(normalizedPath);
    const parentPath = normalizedPath.split("/").slice(0, -1).join("/");
    if (parentPath) {
      plannedDirectories.add(parentPath);
    }
  }

  return {
    issues: [],
    plannedDirectories: Array.from(plannedDirectories).sort((left, right) => left.localeCompare(right)),
    plannedFiles: Array.from(plannedFiles).sort((left, right) => left.localeCompare(right)),
  };
}
