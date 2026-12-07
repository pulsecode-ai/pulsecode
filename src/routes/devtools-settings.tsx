import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { BrandButton } from "#/components/features/settings/brand-button";
import {
  RetrievalDebugConflictError,
  type RetrievalDebugState,
  type RetrievalDebugStopResponse,
} from "#/api/retrieval-debug-service/retrieval-debug-service.api";
import { useRetrievalDebug } from "#/hooks/query/use-retrieval-debug";
import { downloadBlob } from "#/utils/utils";

const DEFAULT_CSV_FILENAME = "retrieval-debug.csv";

function formatRemaining(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60)
    .toString()
    .padStart(2, "0");
  const remainder = (safeSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function downloadCsv(result: RetrievalDebugStopResponse): void {
  downloadBlob(
    new Blob([result.csv], { type: "text/csv;charset=utf-8" }),
    result.csv_filename || DEFAULT_CSV_FILENAME,
  );
}

/**
 * Developer-only settings page for retrieval telemetry.
 *
 * The agent server records the session; this page only starts/stops it, shows
 * its state, and turns the returned CSV into a browser download. The CSV is
 * kept in memory so the page can retry a download the browser blocked.
 */
function DevtoolsSettingsScreen() {
  const { t } = useTranslation("openhands");
  const {
    state,
    sessionId,
    remainingSeconds,
    autoStopDue,
    recordCount,
    lastStop,
    isLoadingStatus,
    isStarting,
    isStopping,
    error,
    start,
    stop,
    resetSession,
  } = useRetrievalDebug();

  const autoStopSessionRef = useRef<string | null>(null);
  const downloadedStopRef = useRef<string | null>(null);

  // Stop once per recording session as soon as the deadline is reached. The
  // server also expires the session at the same deadline, so stopping before
  // the next status refresh is what preserves the CSV payload.
  useEffect(() => {
    if (!autoStopDue || isStopping) return;
    const sessionKey = sessionId ?? "recording";
    if (autoStopSessionRef.current === sessionKey) return;
    autoStopSessionRef.current = sessionKey;
    stop();
  }, [autoStopDue, isStopping, sessionId, stop]);

  useEffect(() => {
    if (state !== "recording") autoStopSessionRef.current = null;
  }, [state]);

  // Download exactly once for each stop result, whether the user stopped the
  // recording or the deadline did. A blocked automatic download leaves the
  // in-memory CSV available through the explicit "save CSV" button below.
  useEffect(() => {
    if (!lastStop) return;
    const stopKey = `${lastStop.session_id}:${lastStop.stopped_at}`;
    if (downloadedStopRef.current === stopKey) return;
    downloadedStopRef.current = stopKey;
    downloadCsv(lastStop);
  }, [lastStop]);

  const saveCsv = useCallback(() => {
    if (lastStop) downloadCsv(lastStop);
  }, [lastStop]);

  const stateLabels: Record<RetrievalDebugState, string> = {
    idle: t(I18nKey.SETTINGS$DEVTOOLS_STATE_IDLE),
    recording: t(I18nKey.SETTINGS$DEVTOOLS_STATE_RECORDING),
    stopped: t(I18nKey.SETTINGS$DEVTOOLS_STATE_STOPPED),
    expired: t(I18nKey.SETTINGS$DEVTOOLS_STATE_EXPIRED),
  };

  const errorMessage = (() => {
    if (!error) return null;
    if (error instanceof RetrievalDebugConflictError) {
      return error.operation === "start"
        ? t(I18nKey.SETTINGS$DEVTOOLS_START_CONFLICT)
        : t(I18nKey.SETTINGS$DEVTOOLS_STOP_CONFLICT);
    }
    if (error instanceof Error && error.message.trim()) {
      return t(I18nKey.SETTINGS$DEVTOOLS_ERROR_GENERIC, {
        message: error.message,
      });
    }
    return t(I18nKey.SETTINGS$DEVTOOLS_STATUS_FAILED);
  })();

  const csvUnavailable = !lastStop && state !== "idle";

  return (
    <div data-testid="devtools-settings-screen" className="flex flex-col gap-6">
      <p className="max-w-prose text-sm leading-5 text-muted">
        {t(I18nKey.SETTINGS$DEVTOOLS_DESCRIPTION)}
      </p>

      <section className="flex flex-col gap-4 rounded-md border border-border bg-surface-raised p-4">
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted">
              {t(I18nKey.SETTINGS$DEVTOOLS_STATE)}
            </dt>
            <dd
              data-testid="devtools-state"
              className="font-mono text-sm text-content"
            >
              {stateLabels[state]}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted">
              {t(I18nKey.SETTINGS$DEVTOOLS_RECORD_COUNT)}
            </dt>
            <dd
              data-testid="devtools-record-count"
              className="font-mono text-sm text-content"
            >
              {recordCount}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted">
              {t(I18nKey.SETTINGS$DEVTOOLS_REMAINING_LABEL)}
            </dt>
            <dd
              data-testid="devtools-remaining"
              aria-live="polite"
              className="font-mono text-sm text-content"
            >
              {remainingSeconds !== null
                ? formatRemaining(remainingSeconds)
                : "—"}
            </dd>
          </div>
        </dl>

        {isLoadingStatus && !lastStop ? (
          <p className="text-sm text-muted">
            {t(I18nKey.SETTINGS$DEVTOOLS_LOADING_STATUS)}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {state === "idle" ? (
            <BrandButton
              testId="devtools-start-button"
              type="button"
              variant="primary"
              isDisabled={isStarting || isStopping}
              aria-busy={isStarting}
              onClick={() => start()}
            >
              {isStarting
                ? t(I18nKey.SETTINGS$DEVTOOLS_STARTING)
                : t(I18nKey.SETTINGS$DEVTOOLS_START)}
            </BrandButton>
          ) : state === "recording" ? (
            <BrandButton
              testId="devtools-stop-button"
              type="button"
              variant="primary"
              isDisabled={isStopping}
              aria-busy={isStopping}
              onClick={() => stop()}
            >
              {isStopping
                ? t(I18nKey.SETTINGS$DEVTOOLS_STOPPING)
                : t(I18nKey.SETTINGS$DEVTOOLS_STOP_AND_DOWNLOAD)}
            </BrandButton>
          ) : (
            <>
              <BrandButton
                testId="devtools-download-last-button"
                type="button"
                variant="primary"
                isDisabled={!lastStop}
                onClick={saveCsv}
              >
                {t(I18nKey.SETTINGS$DEVTOOLS_DOWNLOAD_LAST)}
              </BrandButton>
              <BrandButton
                testId="devtools-start-new-button"
                type="button"
                variant="secondary"
                isDisabled={isStarting}
                aria-busy={isStarting}
                onClick={() => start()}
              >
                {isStarting
                  ? t(I18nKey.SETTINGS$DEVTOOLS_STARTING)
                  : t(I18nKey.SETTINGS$DEVTOOLS_START_NEW)}
              </BrandButton>
            </>
          )}

          {state === "stopped" || state === "expired" ? (
            <BrandButton
              testId="devtools-reset-button"
              type="button"
              variant="tertiary"
              isDisabled={isStopping}
              aria-busy={isStopping}
              onClick={resetSession}
            >
              {t(I18nKey.SETTINGS$DEVTOOLS_RESET_SESSION)}
            </BrandButton>
          ) : null}
        </div>

        {lastStop ? (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <p className="max-w-prose text-xs text-muted">
              {t(I18nKey.SETTINGS$DEVTOOLS_AUTO_DOWNLOAD_HINT)}
            </p>
            <div>
              <BrandButton
                testId="devtools-save-csv-button"
                type="button"
                variant="secondary"
                onClick={saveCsv}
              >
                {t(I18nKey.SETTINGS$DEVTOOLS_SAVE_CSV)}
              </BrandButton>
            </div>
          </div>
        ) : null}

        {csvUnavailable ? (
          <p
            data-testid="devtools-last-csv-unavailable"
            className="text-xs text-muted"
          >
            {t(I18nKey.SETTINGS$DEVTOOLS_LAST_CSV_UNAVAILABLE)}
          </p>
        ) : null}
      </section>

      {errorMessage ? (
        <p data-testid="devtools-error" className="text-sm text-danger">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}

export default DevtoolsSettingsScreen;
