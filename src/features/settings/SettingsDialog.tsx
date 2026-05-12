import { useEffect, useRef, type KeyboardEvent } from "react";
import { FiSettings, FiX } from "react-icons/fi";
import {
  modelSelectionFromValue,
  modelSelectionValue,
  type LlmProviderChoice,
  type UserSettings,
} from "./settingsStorage";

type SettingsDialogProps = {
  errorMessage: string | null;
  isOpen: boolean;
  isWorkspaceOpen: boolean;
  llmProviders: LlmProviderChoice[];
  onClose: () => void;
  onOpen: () => void;
  onSettingsChange: (settings: UserSettings) => void;
  settings: UserSettings;
};

export function SettingsDialog({
  errorMessage,
  isOpen,
  isWorkspaceOpen,
  llmProviders,
  onClose,
  onOpen,
  onSettingsChange,
  settings,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      dialogRef.current?.focus();
    }
  }, [isOpen]);

  function closeDialog(options?: { restoreFocus?: boolean }) {
    onClose();
    if (options?.restoreFocus !== false) {
      window.setTimeout(() => triggerRef.current?.focus(), 0);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeDialog();
    }
  }

  function updateSettings(nextSettings: UserSettings) {
    onSettingsChange(nextSettings);
  }

  const unavailableModels = llmProviders.flatMap((provider) =>
    provider.models
      .filter((model) => !model.available && model.unavailableReason)
      .map((model) => ({
        id: `${provider.id}:${model.id}`,
        reason: model.unavailableReason,
      })),
  );

  return (
    <>
      <div className="file-tree-footer">
        <button
          type="button"
          className="icon-action settings-trigger"
          aria-label="設定を開く"
          aria-expanded={isOpen}
          onClick={onOpen}
          ref={triggerRef}
        >
          <FiSettings aria-hidden="true" focusable="false" />
        </button>
      </div>
      {isOpen ? (
        <div className="settings-backdrop" onMouseDown={() => closeDialog()}>
          <div
            aria-label="設定"
            aria-modal="true"
            className="settings-dialog"
            onKeyDown={handleKeyDown}
            onMouseDown={(event) => event.stopPropagation()}
            ref={dialogRef}
            role="dialog"
            tabIndex={-1}
          >
            <div className="settings-dialog-heading">
              <h2>設定</h2>
              <button
                type="button"
                className="icon-action"
                aria-label="設定を閉じる"
                onClick={() => closeDialog()}
              >
                <FiX aria-hidden="true" focusable="false" />
              </button>
            </div>
            {errorMessage ? <p className="pane-error">{errorMessage}</p> : null}
            <section className="settings-section">
              <h3>AIモデル</h3>
              <label className="settings-field">
                <span>使用するモデル</span>
                <select
                  aria-label="LLMモデル"
                  disabled={!isWorkspaceOpen || llmProviders.length === 0}
                  onChange={(event) =>
                    updateSettings({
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
            <section className="settings-section">
              <h3>UI</h3>
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.wrapEditorLines}
                  onChange={(event) =>
                    updateSettings({ ...settings, wrapEditorLines: event.target.checked })
                  }
                />
                <span>エディターの行を折り返す</span>
              </label>
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.showNoisyDirectories}
                  onChange={(event) =>
                    updateSettings({ ...settings, showNoisyDirectories: event.target.checked })
                  }
                />
                <span>ノイズディレクトリを表示する</span>
              </label>
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.restoreLastWorkspace}
                  onChange={(event) =>
                    updateSettings({ ...settings, restoreLastWorkspace: event.target.checked })
                  }
                />
                <span>最後に開いたワークスペースを復元する</span>
              </label>
            </section>
          </div>
        </div>
      ) : null}
    </>
  );
}
