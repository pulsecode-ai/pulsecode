import { isHttpError } from "@openhands/typescript-client";
import { I18nKey } from "#/i18n/declaration";
import { isCorsOrNetworkError } from "#/utils/user-facing-error";

/**
 * Pick the user-facing text for a retrieval request failure.
 *
 * The Agent Server's `detail` is the most specific explanation, so it wins. A
 * connection-level failure reuses the shared network copy, and everything else
 * (including an error body without `detail`) falls back to the retrieval key.
 * The banner resolves a value that matches an i18n key through `Trans`.
 */
export function getRetrievalErrorMessage(error: unknown): string {
  if (isHttpError(error)) {
    const detail = error.detail?.trim();
    if (detail) return detail;
  }

  if (isCorsOrNetworkError(error)) {
    return I18nKey.ERROR$CORS_OR_NETWORK;
  }

  return I18nKey.ERROR$RETRIEVAL_INTERNAL;
}
