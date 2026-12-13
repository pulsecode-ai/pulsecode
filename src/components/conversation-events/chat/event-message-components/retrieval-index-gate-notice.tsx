import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";

/**
 * Pure display of the SDK's incremental-index build gate (T12): a muted
 * "index update in progress" row in the thinking area while new tool calls
 * are blocked behind the build. No interaction, no store access — the SDK
 * emits "resumed" once the build ends and this row disappears with it.
 */
export function RetrievalIndexGateNotice() {
  const { t } = useTranslation("openhands");

  return (
    <div
      className="my-1 w-full py-1 text-sm"
      data-testid="retrieval-index-gate"
    >
      <span className="flex items-center gap-2 font-normal text-muted">
        <span
          data-testid="retrieval-index-gate-spinner"
          className="inline-block h-3.5 w-3.5 flex-shrink-0 rounded-full border-2 border-transparent border-t-border-input animate-spin"
        />
        {t(I18nKey.RETRIEVAL_INDEX$BUILDING)}
      </span>
    </div>
  );
}
