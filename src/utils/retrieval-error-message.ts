import { isHttpError } from "@openhands/typescript-client";
import { I18nKey } from "#/i18n/declaration";
import { isCorsOrNetworkError } from "#/utils/user-facing-error";

/**
 * Server contract codes we translate to a dedicated, actionable message.
 *
 * The agent server returns them as `{ detail: { code, message } }`; mapping the
 * `code` (instead of echoing the raw `message`) keeps the copy consistent and
 * localized across every client locale.
 */
const RETRIEVAL_ERROR_CODE_KEYS: Record<string, I18nKey> = {
  INVALID_WORKSPACE: I18nKey.ERROR$RETRIEVAL_INVALID_WORKSPACE,
  NEEDS_PROJECT_DIR: I18nKey.ERROR$RETRIEVAL_NEEDS_PROJECT_DIR,
  GITIGNORE_UNWRITABLE: I18nKey.ERROR$RETRIEVAL_GITIGNORE_UNWRITABLE,
};

/**
 * Read the structured `detail.code` from an {@link isHttpError} response body.
 * Flat string details and validation-error arrays carry no code, so they yield
 * `undefined` and the caller falls back to the readable detail.
 */
function getRetrievalErrorCode(error: unknown): string | undefined {
  if (!isHttpError(error)) return undefined;
  const body: unknown = error.response;
  if (typeof body !== "object" || body === null) return undefined;
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail !== "object" || detail === null || Array.isArray(detail)) {
    return undefined;
  }
  const code = (detail as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

/**
 * Pick the user-facing text for a retrieval request failure.
 *
 * A known contract code wins so the message is friendly and localized. Next,
 * the Agent Server's own `detail` (the most specific explanation) is used. A
 * connection-level failure reuses the shared network copy, and everything else
 * (including an error body without `detail`) falls back to the retrieval key.
 * The banner resolves a value that matches an i18n key through `Trans`.
 */
export function getRetrievalErrorMessage(error: unknown): string {
  const code = getRetrievalErrorCode(error);
  if (code && RETRIEVAL_ERROR_CODE_KEYS[code]) {
    return RETRIEVAL_ERROR_CODE_KEYS[code];
  }

  if (isHttpError(error)) {
    const detail = error.detail?.trim();
    if (detail) return detail;
  }

  if (isCorsOrNetworkError(error)) {
    return I18nKey.ERROR$CORS_OR_NETWORK;
  }

  return I18nKey.ERROR$RETRIEVAL_INTERNAL;
}
