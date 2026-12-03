import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useErrorMessageStore } from "#/stores/error-message-store";
import {
  useRetrievalCancel,
  useRetrievalIndexStatus,
  useRetrievalRebuild,
} from "./use-retrieval-index-status";

const {
  statusMock,
  rebuildMock,
  cancelMock,
  RetrievalClientMock,
  isHttpErrorMock,
} = vi.hoisted(() => {
  const statusMock = vi.fn();
  const rebuildMock = vi.fn();
  const cancelMock = vi.fn();
  // Must be a real `function` (not an arrow) so `new RetrievalClient(...)`
  // can construct the mock.
  const RetrievalClientMock = vi.fn(function RetrievalClientMockImpl() {
    return { status: statusMock, rebuild: rebuildMock, cancel: cancelMock };
  });
  const isHttpErrorMock = vi.fn(() => false);
  return {
    statusMock,
    rebuildMock,
    cancelMock,
    RetrievalClientMock,
    isHttpErrorMock,
  };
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

function renderHookWithClient<T>(hook: () => T) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(hook, { wrapper });
}

function httpError(detail: string) {
  return Object.assign(new Error("HTTP request failed"), { detail });
}

describe("retrieval index status error handling", () => {
  beforeEach(() => {
    statusMock.mockReset();
    rebuildMock.mockReset();
    cancelMock.mockReset();
    RetrievalClientMock.mockClear();
    isHttpErrorMock.mockReset();
    isHttpErrorMock.mockReturnValue(false);
    useErrorMessageStore.getState().removeErrorMessage();
  });

  it("surfaces a status load failure on the global error banner", async () => {
    isHttpErrorMock.mockReturnValue(true);
    statusMock.mockRejectedValue(httpError("index metadata is corrupt"));

    const { result } = renderHookWithClient(() =>
      useRetrievalIndexStatus("/workspace/project"),
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() =>
      expect(useErrorMessageStore.getState().errorMessage).toBe(
        "index metadata is corrupt",
      ),
    );
  });

  it("surfaces a rebuild failure on the global error banner", async () => {
    isHttpErrorMock.mockReturnValue(true);
    rebuildMock.mockRejectedValue(httpError("A rebuild is already running."));

    const { result } = renderHookWithClient(() =>
      useRetrievalRebuild("/workspace/project"),
    );

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() =>
      expect(useErrorMessageStore.getState().errorMessage).toBe(
        "A rebuild is already running.",
      ),
    );
  });

  it("surfaces a cancel failure on the global error banner", async () => {
    isHttpErrorMock.mockReturnValue(true);
    cancelMock.mockRejectedValue(httpError("No rebuild to cancel."));

    const { result } = renderHookWithClient(() =>
      useRetrievalCancel("/workspace/project"),
    );

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() =>
      expect(useErrorMessageStore.getState().errorMessage).toBe(
        "No rebuild to cancel.",
      ),
    );
  });
});
