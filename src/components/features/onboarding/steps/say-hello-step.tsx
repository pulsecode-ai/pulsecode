import React from "react";
import { useTranslation } from "react-i18next";
import { ChatSendButton } from "#/components/features/chat/chat-send-button";
import { RecommendedAutomationsLauncher } from "#/components/features/automations/recommended-automations-launcher";
import { WorkspaceSelectionForm } from "#/components/features/home/workspace-selection-form";
import { BrandButton } from "#/components/features/settings/brand-button";
import { useNavigation } from "#/context/navigation-context";
import { useCreateConversation } from "#/hooks/mutation/use-create-conversation";
import { useConversationWorkspace } from "#/hooks/query/use-conversation-workspace";
import { useIsCreatingConversation } from "#/hooks/use-is-creating-conversation";
import { I18nKey } from "#/i18n/declaration";
import type { LocalWorkspace } from "#/types/workspace";

interface SayHelloStepProps {
  onBack: () => void;
  /** Dismisses onboarding without launching a conversation. */
  onClose: () => void;
  /** Called once the conversation has been created — used by the parent
   * modal to mark the onboarding as complete before unmounting. */
  onLaunched: () => void;
}

/**
 * Step 3: pick a workspace, then send a first message that launches a
 * brand-new conversation in it and navigates to that conversation.
 *
 * New conversations must be scoped to a workspace, so this step is two-phase:
 * the workspace picker comes first, and the message composer only renders once
 * a workspace has been chosen. Isolated (Docker) backends manage the workspace
 * on the server, so they skip the picker and launch without a host directory
 * (`requireWorkspace: false`). Completing this step finishes the onboarding
 * flow.
 */
export function SayHelloStep({
  onBack,
  onClose,
  onLaunched,
}: SayHelloStepProps) {
  const { t } = useTranslation("openhands");
  const { navigate } = useNavigation();
  const defaultMessage = t(I18nKey.ONBOARDING$HELLO_DEFAULT_MESSAGE);
  const [message, setMessage] = React.useState(defaultMessage);
  const [workspace, setWorkspace] = React.useState<LocalWorkspace | null>(null);
  const { isolated } = useConversationWorkspace();
  // Isolated backends own the workspace, so the picker is skipped there.
  const showWorkspacePicker = !isolated && !workspace;

  const {
    mutate: createConversation,
    isPending,
    isSuccess,
  } = useCreateConversation();
  const isCreatingElsewhere = useIsCreatingConversation();
  const [launchStatus, setLaunchStatus] = React.useState<
    "idle" | "pending" | "error"
  >("idle");
  const isPendingLaunch =
    launchStatus === "pending" || isPending || isCreatingElsewhere;
  const isLaunching = isPendingLaunch || isSuccess;
  const launchInFlightRef = React.useRef(false);

  const canSubmit =
    !showWorkspacePicker &&
    message.trim().length > 0 &&
    !isLaunching &&
    !launchInFlightRef.current;

  const launchConversation = () => {
    if (showWorkspacePicker || !canSubmit || launchInFlightRef.current) return;
    launchInFlightRef.current = true;
    setLaunchStatus("pending");

    createConversation(
      {
        query: message.trim(),
        workingDir: workspace?.path,
        // Local backends must have a real folder; isolated (Docker) backends
        // manage the workspace themselves and accept no host directory.
        requireWorkspace: !isolated,
        entryPoint: "onboarding_say_hello",
      },
      {
        onSuccess: (data) => {
          navigate(`/conversations/${data.conversation_id}`);
          onLaunched();
        },
        onError: () => {
          launchInFlightRef.current = false;
          setLaunchStatus("error");
        },
      },
    );
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    launchConversation();
  };

  return (
    <div
      data-testid="onboarding-step-say-hello"
      className="flex max-h-[calc(90vh-7rem)] flex-col"
    >
      <header className="flex shrink-0 flex-col gap-2">
        <h2 className="text-2xl font-medium text-contrast">
          {t(I18nKey.ONBOARDING$HELLO_TITLE)}
        </h2>
        <p className="text-sm text-muted">
          {t(I18nKey.ONBOARDING$HELLO_SUBTITLE)}
        </p>
      </header>

      {showWorkspacePicker ? (
        <div
          data-testid="onboarding-workspace-picker"
          className="mt-6 flex w-full flex-col"
        >
          <WorkspaceSelectionForm onConfirm={setWorkspace} />
        </div>
      ) : (
        <>
          {workspace ? (
            <button
              type="button"
              data-testid="onboarding-selected-workspace"
              aria-label={t(I18nKey.HOME$WORKSPACE_PLACEHOLDER)}
              onClick={() => setWorkspace(null)}
              className="mt-4 flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-surface-raised px-3 py-2 text-left text-sm text-contrast hover:bg-contrast/5"
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{workspace.name}</span>
                <span className="truncate text-xs text-muted">
                  {workspace.path}
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted">
                {t(I18nKey.HOME$WORKSPACE_PLACEHOLDER)}
              </span>
            </button>
          ) : null}

          <form
            onSubmit={handleSubmit}
            data-testid="onboarding-hello-input-form"
            className="mt-6 box-border flex w-full shrink-0 flex-col items-start justify-center rounded-composer border border-border bg-surface-raised p-4"
          >
            <div className="relative w-full">
              <div className="box-border flex w-full shrink-0 flex-row items-end justify-between gap-2 p-0 pb-4.5">
                <input
                  data-testid="onboarding-hello-input"
                  aria-label={t(I18nKey.ONBOARDING$HELLO_TITLE)}
                  type="text"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      launchConversation();
                    }
                  }}
                  placeholder={defaultMessage}
                  disabled={isLaunching}
                  // Keep a fixed 16px input size; text-base scales with the host root font size.
                  // eslint-disable-next-line shadcn/no-arbitrary-values
                  className="min-h-5 w-full flex-1 bg-transparent text-[16px] font-normal leading-5 text-contrast outline-none placeholder:text-text-tertiary disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            </div>
            <div className="flex w-full min-w-0 items-center justify-end gap-2">
              <ChatSendButton
                buttonClassName=""
                handleSubmit={launchConversation}
                disabled={!canSubmit}
                isPending={isPendingLaunch}
              />
            </div>
          </form>

          {isPendingLaunch ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-3 text-sm text-muted"
            >
              {t(I18nKey.ONBOARDING$HELLO_LAUNCHING)}
            </p>
          ) : null}
          {launchStatus === "error" ? (
            <div
              role="alert"
              className="mt-3 flex items-center gap-2 text-sm text-danger"
            >
              <span>{t(I18nKey.ERROR$GENERIC)}</span>
              <button
                type="button"
                className="underline underline-offset-2"
                onClick={launchConversation}
              >
                {t(I18nKey.LAUNCH$TRY_AGAIN)}
              </button>
            </div>
          ) : null}

          <div
            data-testid="onboarding-hello-or-separator"
            className="mt-6 flex w-full items-center gap-3"
          >
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs uppercase text-muted">
              {t(I18nKey.LANDING$OR)}
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <div
            data-testid="onboarding-recommended-automations"
            className="flex min-h-0 flex-1 flex-col"
          >
            <RecommendedAutomationsLauncher
              onLaunched={onLaunched}
              scrollableGrid
            />
          </div>
        </>
      )}

      <div className="flex shrink-0 items-center justify-between gap-2 bg-base-secondary pt-7 pb-7">
        <BrandButton
          testId="onboarding-hello-back"
          type="button"
          variant="secondary"
          onClick={onBack}
          isDisabled={isLaunching}
        >
          {t(I18nKey.ONBOARDING$BACK)}
        </BrandButton>
        <BrandButton
          testId="onboarding-hello-close"
          type="button"
          variant="secondary"
          onClick={onClose}
          isDisabled={isLaunching}
        >
          {t(I18nKey.BUTTON$CLOSE)}
        </BrandButton>
      </div>
    </div>
  );
}
