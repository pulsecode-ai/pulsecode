import { describe, expect, it, vi } from "vitest";
import { I18nKey } from "#/i18n/declaration";
import { getRetrievalErrorMessage } from "./retrieval-error-message";

vi.mock("@openhands/typescript-client", () => ({
  isHttpError: (value: unknown) =>
    typeof value === "object" &&
    value !== null &&
    (value as { __http?: boolean }).__http === true,
}));

vi.mock("#/utils/user-facing-error", () => ({
  isCorsOrNetworkError: (value: unknown) =>
    typeof value === "object" &&
    value !== null &&
    (value as { __cors?: boolean }).__cors === true,
}));

/** Mimic the agent server's `{ detail: { code, message } }` error body. */
function httpError(code: string, detail?: string) {
  return {
    __http: true,
    detail,
    response: { detail: { code, message: detail } },
  };
}

describe("getRetrievalErrorMessage", () => {
  it.each([
    ["INVALID_WORKSPACE", I18nKey.ERROR$RETRIEVAL_INVALID_WORKSPACE],
    ["NEEDS_PROJECT_DIR", I18nKey.ERROR$RETRIEVAL_NEEDS_PROJECT_DIR],
    ["GITIGNORE_UNWRITABLE", I18nKey.ERROR$RETRIEVAL_GITIGNORE_UNWRITABLE],
  ])("maps the %s contract code to a friendly key", (code, expected) => {
    expect(getRetrievalErrorMessage(httpError(code, "raw server text"))).toBe(
      expected,
    );
  });

  it("falls back to the server detail for an unmapped http error", () => {
    expect(getRetrievalErrorMessage(httpError("SOMETHING_ELSE", "boom"))).toBe(
      "boom",
    );
  });

  it("uses the shared network copy for a connection failure", () => {
    expect(getRetrievalErrorMessage({ __cors: true })).toBe(
      I18nKey.ERROR$CORS_OR_NETWORK,
    );
  });

  it("falls back to the internal key for an unknown error", () => {
    expect(getRetrievalErrorMessage(new Error("nope"))).toBe(
      I18nKey.ERROR$RETRIEVAL_INTERNAL,
    );
  });
});
