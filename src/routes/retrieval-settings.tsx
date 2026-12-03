import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Database } from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useDebounce } from "#/hooks/use-debounce";
import {
  getDefaultRetrievalWorkspace,
  useRetrievalCancel,
  useRetrievalIndexStatus,
  useRetrievalRebuild,
} from "#/hooks/query/use-retrieval-index-status";
import { SettingsInput } from "#/components/features/settings/settings-input";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ErrorMessageBanner } from "#/components/features/chat/error-message-banner";
import { useErrorMessageStore } from "#/stores/error-message-store";

/**
 * Settings page for the workspace retrieval index: shows the index state,
 * indexed/total file counts, fusion mode, per-channel availability and the
 * last error, and lets the user rebuild or cancel a running rebuild.
 *
 * The workspace defaults to the active conversation's working directory and
 * falls back to the agent server's configured working directory, so the page
 * is usable outside a conversation too.
 */
function RetrievalSettingsScreen() {
  const { t } = useTranslation("openhands");
  const { data: conversation } = useActiveConversation();
  const conversationWorkspace = conversation?.workspace?.working_dir;
  const fallbackWorkspace =
    conversationWorkspace ?? getDefaultRetrievalWorkspace();

  const [workspace, setWorkspace] = useState(fallbackWorkspace);
  const debouncedWorkspace = useDebounce(workspace, 500);

  // The conversation loads asynchronously; fill the field once it arrives if
  // the user has not typed their own workspace yet.
  useEffect(() => {
    if (!workspace && fallbackWorkspace) {
      setWorkspace(fallbackWorkspace);
    }
  }, [fallbackWorkspace, workspace]);

  const {
    data: status,
    isLoading,
    isError,
    refetch,
  } = useRetrievalIndexStatus(debouncedWorkspace);

  const { mutate: rebuild, isPending: isRebuilding } =
    useRetrievalRebuild(debouncedWorkspace);
  const { mutate: cancel, isPending: isCancelling } =
    useRetrievalCancel(debouncedWorkspace);

  const { errorMessage, errorCode, errorClassification, removeErrorMessage } =
    useErrorMessageStore();

  const isBuilding = status?.state === "building";
  const channelEntries = Object.entries(status?.channels ?? {});
  const channelText =
    channelEntries.length > 0
      ? channelEntries.map(([name, state]) => `${name}: ${state}`).join(", ")
      : "—";

  return (
    <div
      data-testid="retrieval-settings-screen"
      className="flex flex-col gap-6"
    >
      {/* This page renders outside the conversation shell, so it shows the
        same global banner the chat composer uses for request failures. */}
      {errorMessage ? (
        <ErrorMessageBanner
          message={errorMessage}
          code={errorCode}
          classification={errorClassification}
          onDismiss={removeErrorMessage}
        />
      ) : null}

      <SettingsInput
        testId="retrieval-workspace-input"
        name="retrieval-workspace"
        label={t(I18nKey.RETRIEVAL$SETTINGS_WORKSPACE)}
        type="text"
        value={workspace}
        placeholder={t(I18nKey.RETRIEVAL$SETTINGS_WORKSPACE_PLACEHOLDER)}
        onChange={setWorkspace}
        startContent={<Database className="size-4 shrink-0" aria-hidden />}
      />

      <section className="rounded-md border border-border bg-surface-raised p-4">
        {isLoading ? (
          <p className="text-sm text-muted">…</p>
        ) : isError ? (
          <p className="text-sm text-danger">
            {t(I18nKey.RETRIEVAL$SETTINGS_LOAD_FAILED)}
          </p>
        ) : status ? (
          <div className="grid gap-3">
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted">
                  {t(I18nKey.RETRIEVAL$SETTINGS_STATE)}
                </dt>
                <dd
                  data-testid="retrieval-status-state"
                  className="font-mono text-sm text-content"
                >
                  {status.state}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted">
                  {t(I18nKey.RETRIEVAL$SETTINGS_MODE)}
                </dt>
                <dd
                  data-testid="retrieval-status-mode"
                  className="font-mono text-sm text-content"
                >
                  {status.mode}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted">
                  {t(I18nKey.RETRIEVAL$SETTINGS_FILES)}
                </dt>
                <dd
                  data-testid="retrieval-status-files"
                  className="font-mono text-sm text-content"
                >
                  {t(I18nKey.RETRIEVAL$SETTINGS_FILES_VALUE, {
                    indexed: status.files_indexed,
                    total: status.files_total,
                  })}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted">
                  {t(I18nKey.RETRIEVAL$SETTINGS_CHANNELS)}
                </dt>
                <dd
                  data-testid="retrieval-status-channels"
                  className="font-mono text-sm text-content break-words"
                >
                  {channelText}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted">
                {t(I18nKey.RETRIEVAL$SETTINGS_LAST_ERROR)}
              </span>
              <span
                data-testid="retrieval-status-last-error"
                className={
                  status.last_error
                    ? "text-sm text-danger break-words"
                    : "text-sm text-muted"
                }
              >
                {status.last_error ?? "—"}
              </span>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <BrandButton
                testId="retrieval-rebuild-button"
                type="button"
                variant="secondary"
                isDisabled={
                  isRebuilding || isCancelling || !debouncedWorkspace.trim()
                }
                aria-busy={isRebuilding}
                onClick={() => {
                  rebuild();
                  refetch();
                }}
              >
                {t(I18nKey.RETRIEVAL$SETTINGS_REBUILD)}
              </BrandButton>
              <BrandButton
                testId="retrieval-cancel-button"
                type="button"
                variant="tertiary"
                isDisabled={!isBuilding || isCancelling}
                aria-busy={isCancelling}
                onClick={() => cancel()}
              >
                {t(I18nKey.RETRIEVAL$SETTINGS_CANCEL)}
              </BrandButton>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

export default RetrievalSettingsScreen;
