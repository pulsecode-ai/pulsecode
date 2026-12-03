import { useCallback, useEffect, useRef, useState } from "react";
import type { RetrievalIndexStatus } from "@openhands/typescript-client/clients";
import { getRetrievalClient } from "./use-retrieval-search";

/**
 * How long a first-time full build may keep running after the user sends a
 * message before we surface the "project is initializing" notice. This is a
 * courtesy threshold, not a failure deadline — the index keeps building.
 */
export const RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS = 300_000;

/** While the notice is visible we re-check status so it hides as soon as
 * the first build reaches `ready`. */
const READY_POLL_INTERVAL_MS = 2_000;

/**
 * T33 forward-compatible field. The agent server will report whether the
 * current build is the workspace's first full build; older servers omit it.
 * See `isFirstFullBuildBuilding` for the fallback used when it is absent.
 */
type RetrievalStatusWithFirstBuild = RetrievalIndexStatus & {
  first_build?: boolean;
};

/**
 * Decide whether `status` reflects a *first* full build that is still in
 * progress.
 *
 * The backend's `first_build` flag is authoritative when present (T33). When it
 * is missing (older server) we fall back to `state === "building"` with
 * `files_indexed === 0`: a fresh manifest has not finished indexing any file
 * yet, whereas an incremental build always starts from an existing index and so
 * reports `files_indexed > 0`. This keeps incremental builds from ever firing
 * the notice.
 */
function isFirstFullBuildBuilding(status: RetrievalIndexStatus): boolean {
  if (status.state !== "building") return false;
  const { first_build: firstBuild } = status as RetrievalStatusWithFirstBuild;
  if (typeof firstBuild === "boolean") return firstBuild;
  return status.files_indexed === 0;
}

export interface UseRetrievalInitializingNotice {
  /** True once a first build has been `building` for the full delay. */
  visible: boolean;
  /**
   * Call synchronously when the user submits a message. If the workspace's
   * first index is still building at that moment, start (or restart) the
   * 300s timer from now.
   */
  notifyUserMessage: () => void;
  /** Hide immediately — index ready, agent replied, or the user dismissed it. */
  dismiss: () => void;
}

/**
 * Surface a calm Info notice when the user sends a message while the
 * workspace's *first* index is still building and stays building past
 * {@link RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS}.
 *
 * Guarantees:
 * - No message sent → no notice (the hook never probes status on mount).
 * - Incremental builds never trigger it (only `first_build`/`files_indexed===0`).
 * - Each new message restarts the wait from that moment.
 * - Hides on `ready`, on agent reply (via {@link UseRetrievalInitializingNotice.dismiss}),
 *   or when the user dismisses it. The build itself is unaffected.
 */
export function useRetrievalInitializingNotice(
  workspace: string | null | undefined,
): UseRetrievalInitializingNotice {
  const [visible, setVisible] = useState(false);
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Bumped on every message / dismiss so async callbacks from a stale cycle
  // cannot flip the state after the user has moved on.
  const generationRef = useRef(0);

  const clearTimers = useCallback(() => {
    if (delayTimerRef.current !== null) {
      clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    generationRef.current += 1;
    clearTimers();
    setVisible(false);
  }, [clearTimers]);

  const notifyUserMessage = useCallback(() => {
    const target = workspace?.trim();
    if (!target) return;

    // A new user message resets the wait to start from this instant.
    generationRef.current += 1;
    const generation = generationRef.current;
    clearTimers();
    setVisible(false);

    // The probe is best-effort: an older server without the status endpoint,
    // or a transient error, must never surface to the user or block sending.
    const readStatus = async (): Promise<RetrievalIndexStatus | null> => {
      try {
        return await getRetrievalClient().status(target);
      } catch {
        return null;
      }
    };

    void (async () => {
      const initial = await readStatus();
      if (generation !== generationRef.current) return;
      // Only a *first* build that is actively building starts the clock.
      if (!initial || !isFirstFullBuildBuilding(initial)) return;

      delayTimerRef.current = setTimeout(() => {
        void (async () => {
          if (generation !== generationRef.current) return;
          const current = await readStatus();
          if (generation !== generationRef.current) return;
          // Re-check: if it finished (or stopped building) during the wait,
          // stay silent.
          if (!current || !isFirstFullBuildBuilding(current)) return;

          setVisible(true);

          // Keep watching so the notice disappears the moment the build
          // reaches `ready` (or otherwise leaves `building`).
          pollTimerRef.current = setInterval(() => {
            void (async () => {
              if (generation !== generationRef.current) return;
              const polled = await readStatus();
              if (generation !== generationRef.current) return;
              if (!polled) return;
              if (polled.state !== "building") dismiss();
            })();
          }, READY_POLL_INTERVAL_MS);
        })();
      }, RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS);
    })();
  }, [workspace, clearTimers, dismiss]);

  // Never leave a timer running after the chat unmounts.
  useEffect(() => () => clearTimers(), [clearTimers]);

  return { visible, notifyUserMessage, dismiss };
}
