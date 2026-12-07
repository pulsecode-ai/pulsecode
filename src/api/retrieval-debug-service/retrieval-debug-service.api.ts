import { isHttpError } from "@openhands/typescript-client";
import { AgentServerClient } from "@openhands/typescript-client/clients";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";

/** Agent-server retrieval telemetry endpoints; the server owns the session. */
const RETRIEVAL_DEBUG_API_PATH = "/api/retrieval/debug";

/** Wire state machine reported by `GET /api/retrieval/debug/status`. */
export type RetrievalDebugState = "idle" | "recording" | "stopped" | "expired";

export interface RetrievalDebugStartResponse {
  session_id: string;
  started_at: string;
  deadline_at: string;
  max_duration_s: number;
  state: "recording";
}

export interface RetrievalDebugStopResponse {
  session_id: string;
  started_at: string;
  stopped_at: string;
  state: "stopped" | "expired";
  record_count: number;
  csv: string;
  csv_filename: string;
}

export interface RetrievalDebugStatusResponse {
  state: RetrievalDebugState;
  session_id?: string;
  started_at?: string;
  remaining_s?: number;
  record_count: number;
  max_duration_s: number;
}

export type RetrievalDebugOperation = "start" | "stop";

/**
 * A start/stop request lost the race against the server's session state: a
 * second start while recording, or a stop with no recording in flight. Kept
 * distinct from transport errors so the page can explain the current state
 * instead of surfacing a raw HTTP message.
 */
export class RetrievalDebugConflictError extends Error {
  constructor(
    public readonly operation: RetrievalDebugOperation,
    detail: string | undefined,
  ) {
    super(
      detail ??
        `Retrieval debug ${operation} conflicts with the current session state.`,
    );
    this.name = "RetrievalDebugConflictError";
  }
}

function agentServerClient(): AgentServerClient {
  // Resolve the client per call: the user can switch the active backend while
  // the debug page is open, and each request must target the current one.
  return new AgentServerClient(getAgentServerClientOptions());
}

async function requestRetrievalDebug<T>(
  operation: RetrievalDebugOperation,
  request: () => Promise<T>,
): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (isHttpError(error) && error.status === 409) {
      throw new RetrievalDebugConflictError(operation, error.detail);
    }
    throw error;
  }
}

interface RetrievalDebugStartRequest {
  /** IANA zone name from the browser, e.g. "Asia/Shanghai". */
  timezone: string | null;
  /** `Date#getTimezoneOffset()`: minutes behind UTC (UTC+8 → -480). */
  utc_offset_minutes: number;
}

function browserTimeZone(): RetrievalDebugStartRequest {
  let timezone: string | null = null;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    timezone = null;
  }
  return { timezone, utc_offset_minutes: new Date().getTimezoneOffset() };
}

export class RetrievalDebugService {
  /** Begin a 10-minute server-side recording session in the browser's zone. */
  start(): Promise<RetrievalDebugStartResponse> {
    return requestRetrievalDebug("start", () =>
      agentServerClient().post<RetrievalDebugStartResponse>(
        `${RETRIEVAL_DEBUG_API_PATH}/start`,
        browserTimeZone(),
      ),
    );
  }

  /** Stop the active session and return its CSV payload. */
  stop(): Promise<RetrievalDebugStopResponse> {
    return requestRetrievalDebug("stop", () =>
      agentServerClient().post<RetrievalDebugStopResponse>(
        `${RETRIEVAL_DEBUG_API_PATH}/stop`,
      ),
    );
  }

  /** Read the current session snapshot. */
  status(): Promise<RetrievalDebugStatusResponse> {
    return agentServerClient().get<RetrievalDebugStatusResponse>(
      `${RETRIEVAL_DEBUG_API_PATH}/status`,
    );
  }
}

export const retrievalDebugService = new RetrievalDebugService();
