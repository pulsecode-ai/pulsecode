import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorIdRow } from "./error-id-row";

const useTranslationMock = vi.hoisted(() =>
  vi.fn(() => ({
    t: (key: string) => `translated:${key}`,
  })),
);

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
});

describe("ErrorIdRow", () => {
  it("renders the label and the id, and copies the id on click", () => {
    render(<ErrorIdRow id="req-42" />);

    const row = screen.getByTestId("error-id-row");
    expect(row).toHaveTextContent("req-42");

    fireEvent.click(screen.getByTestId("error-id-row-copy"));
    expect(copyToClipboard).toHaveBeenCalledWith("req-42");
  });

  it("honors a custom test id", () => {
    render(<ErrorIdRow id="req-42" testId="retrieval-error-id" />);

    expect(screen.getByTestId("retrieval-error-id")).toBeInTheDocument();
    expect(screen.getByTestId("retrieval-error-id-copy")).toBeInTheDocument();
  });
});
