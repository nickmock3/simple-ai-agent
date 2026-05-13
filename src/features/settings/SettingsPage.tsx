import { useMemo, useState } from "react";
import {
  modelSelectionFromValue,
  modelSelectionValue,
  type LlmProviderChoice,
  type LlmSecretProviderId,
  type LlmSecretStatus,
  type UserSettings,
} from "./settingsStorage";

type SettingsPageProps = {
  errorMessage: string | null;
  isWorkspaceOpen: boolean;
  llmProviders: LlmProviderChoice[];
  llmSecretErrors?: Partial<Record<LlmSecretProviderId, string | null | undefined>>;
  llmSecrets?: LlmSecretStatus[];
  onDeleteLlmSecret?: (providerId: LlmSecretProviderId) => Promise<void> | void;
  onSaveLlmSecret?: (providerId: LlmSecretProviderId, apiKey: string) => Promise<void> | void;
  onSettingsChange: (settings: UserSettings) => void;
  settings: UserSettings;
};

type DraftState = Partial<Record<LlmSecretProviderId, string>>;
type ErrorState = Partial<Record<LlmSecretProviderId, string | null>>;

const missingStatus = {
  canDelete: false,
  canUpdate: true,
  isConfigured: false,
  source: "missing" as const,
};

function getSecretStatus(
  statusesByProvider: Partial<Record<LlmSecretProviderId, LlmSecretStatus>>,
  providerId: LlmSecretProviderId,
): LlmSecretStatus {
  return statusesByProvider[providerId] ?? {
    ...missingStatus,
    providerId,
  };
}

function secretStatusText(providerName: string, status: LlmSecretStatus) {
  const suffix = status.maskedSuffix ? ` (末尾 ${status.maskedSuffix})` : "";

  if (status.source === "env") {
    return `${providerName}: 環境変数で設定済み${suffix}`;
  }

  if (status.source === "system") {
    return `${providerName}: アプリに保存済み${suffix}`;
  }

  return `${providerName}: 未設定`;
}

function secretStatusNote(status: LlmSecretStatus) {
  if (status.source === "env") {
    return "環境変数が優先されるため、アプリから変更できません。";
  }

  if (!status.canUpdate && !status.isConfigured) {
    return "この環境ではOS資格情報ストアに保存できません。";
  }

  if (status.source === "system") {
    return "OS資格情報ストアに保存されています。";
  }

  return "まだ設定されていません。";
}

export function SettingsPage({
  errorMessage,
  isWorkspaceOpen,
  llmProviders,
  llmSecretErrors,
  llmSecrets,
  onDeleteLlmSecret,
  onSaveLlmSecret,
  onSettingsChange,
  settings,
}: SettingsPageProps) {
  const [drafts, setDrafts] = useState<DraftState>({});
  const [actionErrors, setActionErrors] = useState<ErrorState>({});
  const [pendingProviderId, setPendingProviderId] = useState<LlmSecretProviderId | null>(null);

  const secretStatuses = llmSecrets ?? [];
  const unavailableModels = llmProviders.flatMap((provider) =>
    provider.models
      .filter((model) => !model.available && model.unavailableReason)
      .map((model) => ({
        id: `${provider.id}:${model.id}`,
        reason: model.unavailableReason,
      })),
  );

  const statusesByProvider = useMemo(() => {
    return Object.fromEntries(
      secretStatuses.map((status) => [status.providerId, status]),
    ) as Partial<Record<LlmSecretProviderId, LlmSecretStatus>>;
  }, [secretStatuses]);

  async function handleSave(providerId: LlmSecretProviderId) {
    const apiKey = drafts[providerId] ?? "";
    if (!apiKey || !onSaveLlmSecret) {
      return;
    }

    setPendingProviderId(providerId);
    setActionErrors((current) => ({ ...current, [providerId]: null }));

    try {
      await onSaveLlmSecret(providerId, apiKey);
      setDrafts((current) => ({ ...current, [providerId]: "" }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "APIキーの保存に失敗しました。";
      setActionErrors((current) => ({ ...current, [providerId]: message }));
    } finally {
      setPendingProviderId((current) => (current === providerId ? null : current));
    }
  }

  async function handleDelete(providerId: LlmSecretProviderId) {
    if (!onDeleteLlmSecret) {
      return;
    }

    setPendingProviderId(providerId);
    setActionErrors((current) => ({ ...current, [providerId]: null }));

    try {
      await onDeleteLlmSecret(providerId);
      setDrafts((current) => ({ ...current, [providerId]: "" }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "APIキーの削除に失敗しました。";
      setActionErrors((current) => ({ ...current, [providerId]: message }));
    } finally {
      setPendingProviderId((current) => (current === providerId ? null : current));
    }
  }

  return (
    <section aria-label="設定" className="settings-page">
      <div className="settings-page-inner">
        <div className="settings-page-heading">
          <h2>設定</h2>
        </div>

        {errorMessage ? (
          <p className="pane-error" role="alert">
            {errorMessage}
          </p>
        ) : null}

        <section className="settings-section">
          <h3>AIモデル</h3>
          <label className="settings-field">
            <span>使用するモデル</span>
            <select
              aria-label="LLMモデル"
              disabled={!isWorkspaceOpen || llmProviders.length === 0}
              onChange={(event) =>
                onSettingsChange({
                  ...settings,
                  modelSelection: modelSelectionFromValue(event.target.value),
                })
              }
              value={modelSelectionValue(settings.modelSelection)}
            >
              {llmProviders.length === 0 ? <option value="">モデルなし</option> : null}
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
          {unavailableModels.length > 0 ? (
            <div className="model-unavailable-reasons" aria-label="利用できないモデル">
              {unavailableModels.map((item) => (
                <p key={item.id}>{item.reason}</p>
              ))}
            </div>
          ) : null}
        </section>

        <section className="settings-section" aria-label="APIキー">
          <h3>APIキー</h3>
          {llmProviders.length === 0 ? <p>利用可能なproviderがありません。</p> : null}
          <div className="settings-provider-list">
            {llmProviders.map((provider) => {
              const providerId = provider.id as LlmSecretProviderId;
              const status = getSecretStatus(statusesByProvider, providerId);
              const draftValue = drafts[providerId] ?? "";
              const isPending = pendingProviderId === providerId;
              const canUpdate = status.canUpdate && status.source !== "env" && Boolean(onSaveLlmSecret);
              const canDelete = status.canDelete && status.source !== "env" && Boolean(onDeleteLlmSecret);
              const providerError = actionErrors[providerId] ?? llmSecretErrors?.[providerId] ?? null;

              return (
                <article
                  aria-label={`${provider.displayName} APIキー設定`}
                  className="settings-provider-card"
                  key={providerId}
                >
                  <div className="settings-provider-header">
                    <h4>{provider.displayName}</h4>
                    <p>{secretStatusText(provider.displayName, status)}</p>
                  </div>

                  <p>{secretStatusNote(status)}</p>

                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleSave(providerId);
                    }}
                  >
                    <label className="settings-field">
                      <span>{provider.displayName} APIキー</span>
                      <input
                        aria-label={`${provider.displayName} APIキー`}
                        autoComplete="off"
                        disabled={!canUpdate || isPending}
                        onChange={(event) => {
                          const value = event.target.value;
                          setDrafts((current) => ({ ...current, [providerId]: value }));
                          setActionErrors((current) => ({ ...current, [providerId]: null }));
                        }}
                        spellCheck={false}
                        type="password"
                        value={draftValue}
                      />
                    </label>

                    <div className="settings-provider-actions">
                      <button
                        type="submit"
                        disabled={!canUpdate || isPending || draftValue.length === 0}
                      >
                        {provider.displayName} APIキーを保存
                      </button>
                      <button
                        type="button"
                        disabled={!canDelete || isPending}
                        onClick={() => {
                          void handleDelete(providerId);
                        }}
                      >
                        {provider.displayName} APIキーを削除
                      </button>
                    </div>
                  </form>

                  {providerError ? (
                    <p className="pane-error" role="alert">
                      {providerError}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>

        <section className="settings-section">
          <h3>UI</h3>
          <label className="settings-check">
            <input
              type="checkbox"
              checked={settings.wrapEditorLines}
              onChange={(event) =>
                onSettingsChange({ ...settings, wrapEditorLines: event.target.checked })
              }
            />
            <span>エディターの行を折り返す</span>
          </label>
          <label className="settings-check">
            <input
              type="checkbox"
              checked={settings.showNoisyDirectories}
              onChange={(event) =>
                onSettingsChange({ ...settings, showNoisyDirectories: event.target.checked })
              }
            />
            <span>ノイズディレクトリを表示する</span>
          </label>
          <label className="settings-check">
            <input
              type="checkbox"
              checked={settings.restoreLastWorkspace}
              onChange={(event) =>
                onSettingsChange({ ...settings, restoreLastWorkspace: event.target.checked })
              }
            />
            <span>最後に開いたワークスペースを復元する</span>
          </label>
        </section>
      </div>
    </section>
  );
}
