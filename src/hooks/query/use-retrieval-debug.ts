import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  retrievalDebugService,
  type RetrievalDebugStartResponse,
  type RetrievalDebugState,
  type RetrievalDebugStatusResponse,
  type RetrievalDebugStopResponse,
} from "#/api/retrieval-debug-service/retrieval-debug-service.api";

/** Root of the single server-owned debug session snapshot. */
export const RETRIEVAL_DEBUG_STATUS_QUERY_KEY = [
  "retrieval",
  "debug",
  "status",
] as const;

/** Poll the remaining time while a recording session is active. */
const RECORDING_POLL_INTERVAL_MS = 1_000;

/** Server default when it has not answered with a duration yet. */
const DEFAULT_MAX_DURATION_S = 600;

function statusFromStart(
  data: RetrievalDebugStartResponse,
): RetrievalDebugStatusResponse {
  return {
    state: data.state,
    session_id: data.session_id,
    started_at: data.started_at,
    remaining_s: data.max_duration_s,
    record_count: 0,
    max_duration_s: data.max_duration_s,
  };
}

function statusFromStop(
  data: RetrievalDebugStopResponse,
  maxDurationSeconds: number,
): RetrievalDebugStatusResponse {
  return {
    state: data.state,
    session_id: data.session_id,
    started_at: data.started_at,
    remaining_s: 0,
    record_count: data.record_count,
    max_duration_s: maxDurationSeconds,
  };
}

function statusIdle(maxDurationSeconds: number): RetrievalDebugStatusResponse {
  return {
    state: "idle",

    record_count: 0,
    max_duration_s: maxDurationSeconds,
  };
}

export interface UseRetrievalDebugResult {
  /** Display state: the last stop response wins over a stale status snapshot. */
  state: RetrievalDebugState;
  sessionId: string | null;
  startedAt: string | null;
  /** Locally ticking seconds left; `null` unless recording. */
  remainingSeconds: number | null;
  /** Server-reported seconds left, used to catch clock skew / server expiry. */
  serverRemainingSeconds: number | null;
  /** True when the recording deadline has been reached and stop is due. */
  autoStopDue: boolean;
  recordCount: number;
  maxDurationSeconds: number;
  /** Full stop result, including the CSV payload held in memory. */
  lastStop: RetrievalDebugStopResponse | null;
  isLoadingStatus: boolean;
  isStarting: boolean;
  isStopping: boolean;
  error: unknown;
  start: () => void;
  stop: () => void;
  resetSession: () => void;
}

/**
 * Drive the retrieval debug session on the agent server.
 *
 * `status` is the source of truth on page load and while recording (polled once
 * a second for `remaining_s` / `record_count`). `start` / `stop` optimistically
 * update that snapshot so the button state flips immediately; the CSV from a
 * stop stays in memory on `lastStop` because `GET /status` does not return it.
 */
export function useRetrievalDebug(): UseRetrievalDebugResult {
  const queryClient = useQueryClient();
  const [startResult, setStartResult] =
    useState<RetrievalDebugStartResponse | null>(null);
  const [lastStop, setLastStop] = useState<RetrievalDebugStopResponse | null>(
    null,
  );
  const [mutationError, setMutationError] = useState<unknown>(null);
  const autoResetRef = useRef<string | null>(null);
  const [keptCsvAfterReset, setKeptCsvAfterReset] = useState(false);

  const statusQuery = useQuery<RetrievalDebugStatusResponse>({
    queryKey: RETRIEVAL_DEBUG_STATUS_QUERY_KEY,
    queryFn: () => retrievalDebugService.status(),
    retry: false,
    staleTime: 0,
    meta: { disableToast: true },
    refetchInterval: (query) =>
      query.state.data?.state === "recording"
        ? RECORDING_POLL_INTERVAL_MS
        : false,
  });

  const startMutation = useMutation({
    mutationFn: () => retrievalDebugService.start(),
    meta: { disableToast: true },
    onMutate: () => {
      setMutationError(null);
      setLastStop(null);
      setStartResult(null);
      setKeptCsvAfterReset(false);
    },
    onSuccess: (data) => {
      setStartResult(data);
      queryClient.setQueryData<RetrievalDebugStatusResponse>(
        RETRIEVAL_DEBUG_STATUS_QUERY_KEY,
        statusFromStart(data),
      );
    },
    onError: (error) => {
      setMutationError(error);
      void queryClient.invalidateQueries({
        queryKey: RETRIEVAL_DEBUG_STATUS_QUERY_KEY,
      });
    },
  });

  const stopMutation = useMutation({
    mutationFn: () => retrievalDebugService.stop(),
    meta: { disableToast: true },
    onMutate: () => {
      setMutationError(null);
    },
    onSuccess: (data) => {
      setLastStop(data);
      setKeptCsvAfterReset(false);
      const maxDurationSeconds =
        statusQuery.data?.max_duration_s ?? DEFAULT_MAX_DURATION_S;
      queryClient.setQueryData<RetrievalDebugStatusResponse>(
        RETRIEVAL_DEBUG_STATUS_QUERY_KEY,
        statusFromStop(data, maxDurationSeconds),
      );
    },
    onError: (error) => {
      setMutationError(error);
      void queryClient.invalidateQueries({
        queryKey: RETRIEVAL_DEBUG_STATUS_QUERY_KEY,
      });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => retrievalDebugService.stop(),
    meta: { disableToast: true },
    onMutate: () => {
      setMutationError(null);
    },
    onSuccess: (data) => {
      setLastStop(data.record_count > 0 ? data : null);
      setKeptCsvAfterReset(data.record_count > 0);
      const maxDurationSeconds =
        statusQuery.data?.max_duration_s ?? DEFAULT_MAX_DURATION_S;
      queryClient.setQueryData<RetrievalDebugStatusResponse>(
        RETRIEVAL_DEBUG_STATUS_QUERY_KEY,
        statusIdle(maxDurationSeconds),
      );
      void queryClient.invalidateQueries({
        queryKey: RETRIEVAL_DEBUG_STATUS_QUERY_KEY,
      });
    },
    onError: (error) => {
      setMutationError(error);
      void queryClient.invalidateQueries({
        queryKey: RETRIEVAL_DEBUG_STATUS_QUERY_KEY,
      });
    },
  });

  const serverStatus = statusQuery.data;
  const state: RetrievalDebugState =
    lastStop && !keptCsvAfterReset
      ? lastStop.state
      : (serverStatus?.state ?? "idle");

  // Ignore a start response that belongs to a previous session after another
  // tab (or the server) has moved on to a new one.
  const currentSessionId =
    serverStatus?.session_id ?? startResult?.session_id ?? null;
  const effectiveStart =
    startResult &&
    (!serverStatus?.session_id ||
      serverStatus.session_id === startResult.session_id)
      ? startResult
      : null;

  const startedAt =
    lastStop?.started_at ??
    serverStatus?.started_at ??
    effectiveStart?.started_at ??
    null;
  const maxDurationSeconds =
    serverStatus?.max_duration_s ??
    effectiveStart?.max_duration_s ??
    DEFAULT_MAX_DURATION_S;

  const deadlineMs = useMemo(() => {
    if (effectiveStart?.deadline_at) {
      const parsed = Date.parse(effectiveStart.deadline_at);
      if (Number.isFinite(parsed)) return parsed;
    }
    if (!startedAt) return null;
    const parsed = Date.parse(startedAt);
    return Number.isFinite(parsed) ? parsed + maxDurationSeconds * 1_000 : null;
  }, [effectiveStart?.deadline_at, startedAt, maxDurationSeconds]);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (state !== "recording") return undefined;
    setNowMs(Date.now());
    const interval = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [state]);

  const serverRemainingSeconds =
    typeof serverStatus?.remaining_s === "number"
      ? Math.max(0, Math.floor(serverStatus.remaining_s))
      : null;

  const remainingSeconds =
    state !== "recording"
      ? null
      : deadlineMs !== null
        ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1_000))
        : serverRemainingSeconds;

  const autoStopDue =
    state === "recording" &&
    ((remainingSeconds !== null && remainingSeconds <= 0) ||
      serverRemainingSeconds === 0);

  const recordCount = keptCsvAfterReset
    ? (serverStatus?.record_count ?? 0)
    : (lastStop?.record_count ?? serverStatus?.record_count ?? 0);

  const start = useCallback(() => {
    startMutation.mutate();
  }, [startMutation.mutate]);

  const stop = useCallback(() => {
    stopMutation.mutate();
  }, [stopMutation.mutate]);

  const resetSession = useCallback(() => {
    if (state === "stopped" || state === "expired") {
      resetMutation.mutate();
      return;
    }
    void statusQuery.refetch();
  }, [state, resetMutation.mutate, statusQuery.refetch]);

  // An expired recording with zero rows is leftover state; clear it
  // automatically so the start button is not blocked by it.
  useEffect(() => {
    if (state !== "expired" || recordCount !== 0 || resetMutation.isPending) {
      return;
    }
    const key = serverStatus?.session_id ?? "expired";
    if (autoResetRef.current === key) return;
    autoResetRef.current = key;
    resetMutation.mutate();
  }, [
    state,
    recordCount,
    serverStatus?.session_id,
    resetMutation.isPending,
    resetMutation.mutate,
  ]);

  return {
    state,
    sessionId: lastStop?.session_id ?? currentSessionId,
    startedAt,
    remainingSeconds,
    serverRemainingSeconds,
    autoStopDue,
    recordCount,
    maxDurationSeconds,
    lastStop,
    isLoadingStatus: statusQuery.isLoading,
    isStarting: startMutation.isPending,
    isStopping: stopMutation.isPending || resetMutation.isPending,
    error: mutationError ?? (statusQuery.isError ? statusQuery.error : null),
    start,
    stop,
    resetSession,
  };
}
