import {
  isHttpError,
  type ErrorClassification,
} from "@openhands/typescript-client";
import { I18nKey } from "#/i18n/declaration";
import { getRetrievalErrorMessage } from "#/utils/retrieval-error-message";

/** Statuses where an identical request may succeed later without changes. */
const RETRYABLE_STATUSES = new Set([408, 425, 429, 502, 503, 504]);

export interface RetrievalErrorView {
  /** i18n key or server-provided text; the banner/`t` renders it. */
  message: string;
  /** Machine-readable server code (e.g. `INVALID_WORKSPACE`), if any. */
  code: string | null;
  /** Server correlation id for a true 5xx failure, if any. */
  errorId: string | null;
  /** Four-way classification driving the banner icon/copy. */
  classification: ErrorClassification;
}

function bodyRecord(error: unknown): Record<string, unknown> | null {
  if (!isHttpError(error)) return null;
  const body = error.response;
  if (typeof body !== "object" || body === null) return null;
  return body as Record<string, unknown>;
}

function readString(
  source: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = source?.[key];
  return typeof value === "string" && value ? value : null;
}

function classify(
  status: number | undefined,
  retryable: boolean,
): ErrorClassification {
  if (status === 401 || status === 403) {
    return { kind: "auth", retryable: false, user_action: "settings" };
  }
  if (retryable) {
    return {
      kind: status === 429 ? "rate_limit" : "transient",
      retryable: true,
      user_action: "retry",
    };
  }
  if (status !== undefined && status >= 500) {
    return { kind: "internal", retryable: false, user_action: "none" };
  }
  if (status !== undefined && status >= 400) {
    return { kind: "config", retryable: false, user_action: "settings" };
  }
  return { kind: "unknown", retryable: false, user_action: "none" };
}

/**
 * Turn an index/retrieval failure into the four-way UI view.
 *
 * The agent server now returns additive `code`/`retryable`/`error_id` fields
 * next to `detail`. A retryable failure (busy/impaired service) maps to a
 * warning "temporarily unavailable" banner; a true 5xx maps to a red internal
 * error with its `error_id` so the user can report it. Unknown shapes (a mock
 * `HttpError` without a status in tests) keep the server's own detail text.
 */
export function describeRetrievalError(error: unknown): RetrievalErrorView {
  const status = isHttpError(error) ? error.status : undefined;
  const body = bodyRecord(error);
  const detail = body?.detail;
  const detailRecord =
    typeof detail === "object" && detail !== null && !Array.isArray(detail)
      ? (detail as Record<string, unknown>)
      : null;

  const code = readString(body, "code") ?? readString(detailRecord, "code");
  const retryable =
    body?.retryable === true ||
    (status !== undefined && RETRYABLE_STATUSES.has(status));
  // The X-Request-ID response header is the authoritative correlation id;
  // the body `error_id` stays as a fallback for older servers. Retryable
  // failures (busy/impaired service) never surface an id to the user.
  const requestId =
    isHttpError(error) && error.requestId ? error.requestId : null;
  const errorId = retryable
    ? null
    : (requestId ?? readString(body, "error_id"));

  let message = getRetrievalErrorMessage(error);
  if (retryable) {
    message = I18nKey.ERROR$RETRIEVAL_UNAVAILABLE;
  } else if (status !== undefined && status >= 500) {
    message = I18nKey.ERROR$RETRIEVAL_INTERNAL;
  }

  return {
    message,
    code,
    errorId,
    classification: classify(status, retryable),
  };
}
