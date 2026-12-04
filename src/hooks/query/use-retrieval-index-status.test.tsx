import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useErrorMessageStore } from "#/stores/error-message-store";
import {
  useRetrievalCancel,
  useRetrievalEnsure,
  useRetrievalIndexStatus,
  useRetrievalRebuild,
  useRetrievalResolve,
} from "./use-retrieval-index-status";

const {
  statusMock,
  rebuildMock,
  cancelMock,
  resolveMock,
  ensureMock,
  RetrievalClientMock,
  isHttpErrorMock,
} = vi.hoisted(() => {
  const statusMock = vi.fn();
  const rebuildMock = vi.fn();
  const cancelMock = vi.fn();
  const resolveMock = vi.fn();
  const ensureMock = vi.fn();
  // Must be a real `function` (not an arrow) so `new RetrievalClient(...)`
  // can construct the mock.
  const RetrievalClientMock = vi.fn(function RetrievalClientMockImpl() {
    return {
      status: statusMock,
      rebuild: rebuildMock,
      cancel: cancelMock,
      resolve: resolveMock,
      ensure: ensureMock,
    };
  });
  const isHttpErrorMock = vi.fn(() => false);
  return {
    statusMock,
    rebuildMock,
    cancelMock,
    resolveMock,
    ensureMock,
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
    resolveMock.mockReset();
    ensureMock.mockReset();
    RetrievalClientMock.mockClear();
    isHttpErrorMock.mockReset();
    isHttpErrorMock.mockReturnValue(false);
    useErrorMessageStore.getState().removeErrorMessage();
  });

  it("keeps a status load failure on the query instead of the global banner", async () => {
    isHttpErrorMock.mockReturnValue(true);
    statusMock.mockRejectedValue(httpError("index metadata is corrupt"));

    const { result } = renderHookWithClient(() =>
      useRetrievalIndexStatus("/workspace/project"),
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    // Status errors render inline on the settings page, never on the global banner.
    expect(useErrorMessageStore.getState().errorMessage).toBeNull();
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
describe("retrieval resolve", () => {
  beforeEach(() => {
    resolveMock.mockReset();
    RetrievalClientMock.mockClear();
    isHttpErrorMock.mockReset();
    isHttpErrorMock.mockReturnValue(false);
    useErrorMessageStore.getState().removeErrorMessage();
  });

  it("returns the resolved project root for a workspace", async () => {
    resolveMock.mockResolvedValue({
      project_root: "/workspace/project",
      mode: "git",
      registered: ["/workspace/project"],
      exists: true,
      is_git: true,
    });

    const { result } = renderHookWithClient(() =>
      useRetrievalResolve("/workspace/project"),
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(resolveMock).toHaveBeenCalledWith("/workspace/project");
    expect(result.current.data?.project_root).toBe("/workspace/project");
    expect(result.current.data?.mode).toBe("git");
  });

  it("keeps a resolve failure on the query instead of the global banner", async () => {
    isHttpErrorMock.mockReturnValue(true);
    resolveMock.mockRejectedValue(httpError("未知的 workspace 标识或路径：x"));

    const { result } = renderHookWithClient(() => useRetrievalResolve("x"));

    await waitFor(() => expect(result.current.isError).toBe(true));
    // Resolve errors are shown inline on the settings page, not as a toast/banner.
    expect(useErrorMessageStore.getState().errorMessage).toBeNull();
  });
});

describe("retrieval ensure", () => {
  beforeEach(() => {
    ensureMock.mockReset();
    RetrievalClientMock.mockClear();
    useErrorMessageStore.getState().removeErrorMessage();
  });

  it("requests a background build for the workspace", async () => {
    ensureMock.mockResolvedValue({ accepted: true, state: "building" });

    const { result } = renderHookWithClient(() =>
      useRetrievalEnsure("/workspace/project"),
    );

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(ensureMock).toHaveBeenCalledWith({
      workspace: "/workspace/project",
      background: true,
    });
  });
});
