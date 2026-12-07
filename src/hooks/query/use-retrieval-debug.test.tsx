import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRetrievalDebug } from "./use-retrieval-debug";

const { statusMock, startMock, stopMock } = vi.hoisted(() => ({
  statusMock: vi.fn(),
  startMock: vi.fn(),
  stopMock: vi.fn(),
}));

vi.mock("#/api/retrieval-debug-service/retrieval-debug-service.api", () => ({
  retrievalDebugService: {
    status: statusMock,
    start: startMock,
    stop: stopMock,
  },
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

const IDLE_STATUS = {
  state: "idle" as const,
  record_count: 0,
  max_duration_s: 600,
};

describe("useRetrievalDebug reset behaviour", () => {
  beforeEach(() => {
    statusMock.mockReset();
    startMock.mockReset();
    stopMock.mockReset();
  });

  it("expired 且 0 条记录时自动清除并回到 idle", async () => {
    statusMock
      .mockResolvedValueOnce({
        state: "expired",
        session_id: "s-empty",
        started_at: "2026-12-07T19:42:11+08:00",
        remaining_s: 0,
        record_count: 0,
        max_duration_s: 600,
      })
      .mockResolvedValue(IDLE_STATUS);
    stopMock.mockResolvedValue({
      session_id: "s-empty",
      started_at: "2026-12-07T19:42:11+08:00",
      stopped_at: "2026-12-07T19:52:11+08:00",
      state: "expired",
      record_count: 0,
      csv: "",
      csv_filename: "pulsecode-empty-log.csv",
    });

    const { result } = renderHookWithClient(() => useRetrievalDebug());

    await waitFor(() => expect(stopMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.state).toBe("idle"));
    expect(result.current.lastStop).toBeNull();
  });

  it("expired 且有记录时点击清除，保留 CSV 并回到 idle", async () => {
    statusMock
      .mockResolvedValueOnce({
        state: "expired",
        session_id: "s-data",
        started_at: "2026-12-07T19:42:11+08:00",
        remaining_s: 0,
        record_count: 3,
        max_duration_s: 600,
      })
      .mockResolvedValue(IDLE_STATUS);
    stopMock.mockResolvedValue({
      session_id: "s-data",
      started_at: "2026-12-07T19:42:11+08:00",
      stopped_at: "2026-12-07T19:52:11+08:00",
      state: "expired",
      record_count: 3,
      csv: "seq,mode\n1,index",
      csv_filename: "pulsecode-data-log.csv",
    });

    const { result } = renderHookWithClient(() => useRetrievalDebug());

    await waitFor(() => expect(result.current.state).toBe("expired"));
    expect(stopMock).not.toHaveBeenCalled();

    act(() => result.current.resetSession());

    await waitFor(() => expect(result.current.state).toBe("idle"));
    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(result.current.lastStop?.record_count).toBe(3);
  });
});
