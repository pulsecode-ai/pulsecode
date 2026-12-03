import { useTranslation } from "react-i18next";
import { Info, X } from "lucide-react";
import { I18nKey } from "#/i18n/declaration";

/**
 * Info-style notice shown above the composer when the user sends a message
 * while the workspace's first index is still building (see
 * `useRetrievalInitializingNotice`).
 *
 * It reuses the bottom banner slot and footprint of `ErrorMessageBanner` but
 * is deliberately NOT an error: informational icon/colour, no red, and no
 * send-blocking behaviour — the conversation keeps flowing underneath it.
 */
export function RetrievalInitializingBanner({
  onDismiss,
}: {
  onDismiss: () => void;
}) {
  const { t } = useTranslation("openhands");
  return (
    <div
      role="status"
      className="flex w-full items-center gap-2 rounded-lg border border-border bg-surface-raised p-2 text-foreground"
      data-testid="retrieval-initializing-banner"
    >
      <Info
        aria-hidden
        className="h-4 w-4 shrink-0 text-info"
        strokeWidth={2}
        data-testid="retrieval-initializing-banner-icon"
      />
      <div
        className="min-w-0 flex-1 break-words text-sm text-muted"
        data-testid="retrieval-initializing-banner-content"
      >
        {t(I18nKey.RETRIEVAL$INITIALIZING_NOTICE)}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 cursor-pointer rounded-md p-1 text-muted hover:bg-interactive-hover hover:text-foreground"
        aria-label={t(I18nKey.BUTTON$CLOSE)}
        data-testid="retrieval-initializing-banner-dismiss"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
