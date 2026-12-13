import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorMessageBanner } from "./error-message-banner";

const i18nMocks = vi.hoisted(() => ({
  exists: vi.fn().mockReturnValue(false),
}));

const useTranslationMock = vi.hoisted(() =>
  vi.fn((_namespace: string) => ({
    t: (key: string) => `translated:${key}`,
    i18n: { exists: i18nMocks.exists },
  })),
);

vi.mock("#/i18n", () => ({
  default: {
    exists: i18nMocks.exists,
  },
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: useTranslationMock,
}));

vi.mock("#/utils/copy-to-clipboard", () => ({
  copyToClipboard: vi.fn().mockResolvedValue(true),
}));

const { copyToClipboard } = await import("#/utils/copy-to-clipboard");

afterEach(() => {
  vi.clearAllMocks();
  i18nMocks.exists.mockReturnValue(false);
});

describe("ErrorMessageBanner request id", () => {
  it("shows a copyable request id for a non-retryable failure", () => {
    render(
      <ErrorMessageBanner
        message="internal error"
        errorId="req-1"
        classification={{
          kind: "internal",
          retryable: false,
          user_action: "none",
        }}
      />,
    );

    const row = screen.getByTestId("error-message-banner-error-id");
    expect(row).toHaveTextContent("req-1");

    fireEvent.click(screen.getByTestId("error-message-banner-error-id-copy"));
    expect(copyToClipboard).toHaveBeenCalledWith("req-1");
  });

  it("hides the request id for a retryable failure", () => {
    render(
      <ErrorMessageBanner
        message="temporarily unavailable"
        errorId="req-1"
        classification={{
          kind: "transient",
          retryable: true,
          user_action: "retry",
        }}
      />,
    );

    expect(screen.queryByTestId("error-message-banner-error-id")).toBeNull();
    expect(copyToClipboard).not.toHaveBeenCalled();
  });

  it("hides the request id when none was captured", () => {
    render(
      <ErrorMessageBanner
        message="internal error"
        classification={{
          kind: "internal",
          retryable: false,
          user_action: "none",
        }}
      />,
    );

    expect(screen.queryByTestId("error-message-banner-error-id")).toBeNull();
  });
});
