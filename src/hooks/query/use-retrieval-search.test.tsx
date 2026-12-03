import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nKey } from "#/i18n/declaration";
import { useErrorMessageStore } from "#/stores/error-message-store";
import { useRetrievalSearch } from "./use-retrieval-search";

const { searchMock, RetrievalClientMock, isHttpErrorMock } = vi.hoisted(() => {
  const searchMock = vi.fn();
  // Must be a real `function` (not an arrow) so `new RetrievalClient(...)`
  // in the hook can construct the mock.
  const RetrievalClientMock = vi.fn(function RetrievalClientMockImpl() {
    return { search: searchMock };
  });
  const isHttpErrorMock = vi.fn(() => false);
  return { searchMock, RetrievalClientMock, isHttpErrorMock };
});

vi.mock("@openhands/typescript-client", () => ({
  RetrievalClient: RetrievalClientMock,
  isHttpError: isHttpErrorMock,
}));

vi.mock("#/api/agent-server-client-options", () => ({
  getAgentServerClientOptions: vi.fn(() => ({
    host: "http://localhost:8000",
    apiKey: "test-key",
    workingDir: "/workspace/project",
  })),
}));

function renderUseRetrievalSearch(options: {
  workspace: string | null;
  query: string;
  mode?: "hybrid" | "lexical" | "vector" | "graph";
  topK?: number;
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useRetrievalSearch(options), { wrapper });
}

describe("useRetrievalSearch", () => {
  beforeEach(() => {
    searchMock.mockReset();
    RetrievalClientMock.mockClear();
    isHttpErrorMock.mockReset();
    isHttpErrorMock.mockReturnValue(false);
    useErrorMessageStore.getState().removeErrorMessage();
  });

  it("searches the conversation workspace with the requested mode and topK", async () => {
    const response = {
      query: "useRetrievalSearch",
      mode: "lexical",
      took_ms: 4,
      results: [],
      degraded: null,
    };
    searchMock.mockResolvedValue(response);

    const { result } = renderUseRetrievalSearch({
      workspace: "/workspace/project",
      query: "  useRetrievalSearch  ",
      mode: "lexical",
      topK: 5,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(RetrievalClientMock).toHaveBeenCalledTimes(1);
    expect(searchMock).toHaveBeenCalledWith({
      workspace: "/workspace/project",
      query: "useRetrievalSearch",
      mode: "lexical",
      top_k: 5,
    });
    expect(result.current.data).toEqual(response);
  });

  it("does not query without a workspace", () => {
    const { result } = renderUseRetrievalSearch({
      workspace: null,
      query: "anything",
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("does not query with an empty or whitespace-only query", () => {
    const { result } = renderUseRetrievalSearch({
      workspace: "/workspace/project",
      query: "   ",
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("shows the server's detail on the global error banner", async () => {
    isHttpErrorMock.mockReturnValue(true);
    searchMock.mockRejectedValue(
      Object.assign(new Error("HTTP 409 Conflict"), {
        detail: " The index is still building. ",
      }),
    );

    const { result } = renderUseRetrievalSearch({
      workspace: "/workspace/project",
      query: "manager",
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() =>
      expect(useErrorMessageStore.getState().errorMessage).toBe(
        "The index is still building.",
      ),
    );
  });

  it("falls back to the retrieval internal key when no detail is available", async () => {
    searchMock.mockRejectedValue(new Error("socket hang up"));

    const { result } = renderUseRetrievalSearch({
      workspace: "/workspace/project",
      query: "manager",
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() =>
      expect(useErrorMessageStore.getState().errorMessage).toBe(
        I18nKey.ERROR$RETRIEVAL_INTERNAL,
      ),
    );
  });
});
