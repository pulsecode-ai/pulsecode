import { HttpError } from "@openhands/typescript-client";
import { describe, expect, it } from "vitest";
import { I18nKey } from "#/i18n/declaration";
import { describeRetrievalError } from "./retrieval-error-classification";

function httpError(status: number, body?: unknown) {
  return new HttpError(status, "Error", body);
}

describe("describeRetrievalError", () => {
  it("classifies a retryable service failure as transient", () => {
    const view = describeRetrievalError(
      httpError(503, {
        code: "UNAVAILABLE",
        retryable: true,
        hint: "retry_later",
      }),
    );
    expect(view.classification).toMatchObject({
      kind: "transient",
      retryable: true,
      user_action: "retry",
    });
    expect(view.message).toBe(I18nKey.ERROR$RETRIEVAL_UNAVAILABLE);
    expect(view.code).toBe("UNAVAILABLE");
  });

  it("classifies a true 5xx as internal and keeps the error id", () => {
    const view = describeRetrievalError(
      httpError(500, { error_id: "abc123", code: "INTERNAL" }),
    );
    expect(view.classification).toMatchObject({
      kind: "internal",
      retryable: false,
    });
    expect(view.message).toBe(I18nKey.ERROR$RETRIEVAL_INTERNAL);
    expect(view.errorId).toBe("abc123");
  });

  it("classifies an auth failure for the settings action", () => {
    const view = describeRetrievalError(httpError(401, {}));
    expect(view.classification).toMatchObject({
      kind: "auth",
      user_action: "settings",
    });
  });

  it("prefers the X-Request-ID header over the body error id", () => {
    const view = describeRetrievalError(
      new HttpError(500, "Error", { error_id: "body-id" }, "boom", "req-1"),
    );
    expect(view.classification).toMatchObject({
      kind: "internal",
      retryable: false,
    });
    expect(view.errorId).toBe("req-1");
  });

  it("hides any id for a retryable failure, header or body", () => {
    const view = describeRetrievalError(
      new HttpError(
        429,
        "Error",
        { error_id: "body-id", retryable: true },
        "slow down",
        "req-2",
      ),
    );
    expect(view.classification).toMatchObject({
      kind: "rate_limit",
      retryable: true,
    });
    expect(view.errorId).toBeNull();
  });

  it("falls back to the body error id when the header is absent", () => {
    const view = describeRetrievalError(
      httpError(500, { error_id: "body-id" }),
    );
    expect(view.errorId).toBe("body-id");
  });

  it("uses the server detail code for a fixable input error", () => {
    const view = describeRetrievalError(
      httpError(400, { detail: { code: "INVALID_WORKSPACE", message: "x" } }),
    );
    expect(view.classification.kind).toBe("config");
    expect(view.code).toBe("INVALID_WORKSPACE");
    expect(view.message).toBe(I18nKey.ERROR$RETRIEVAL_INVALID_WORKSPACE);
  });
});
