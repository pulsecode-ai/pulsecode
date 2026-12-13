import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nKey } from "#/i18n/declaration";
import { RetrievalIndexGateNotice } from "./retrieval-index-gate-notice";

const useTranslationMock = vi.hoisted(() =>
  vi.fn((namespace: string) => ({
    t: (key: string) =>
      namespace === "openhands" ? `translated:${key}` : `missing:${key}`,
  })),
);

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: useTranslationMock,
}));

describe("retrieval index gate notice", () => {
  it("shows the translated index-update message with a spinner", () => {
    render(<RetrievalIndexGateNotice />);
    expect(screen.getByTestId("retrieval-index-gate")).toBeDefined();
    expect(
      screen.getByText(`translated:${I18nKey.RETRIEVAL_INDEX$BUILDING}`),
    ).toBeDefined();
    expect(screen.getByTestId("retrieval-index-gate-spinner")).toBeDefined();
  });
});
