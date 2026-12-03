import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RetrievalIndexStatus } from "@openhands/typescript-client/clients";
import {
  RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS,
  useRetrievalInitializingNotice,
} from "./use-retrieval-initializing-notice";

const { statusMock } = vi.hoisted(() => ({ statusMock: vi.fn() }));

vi.mock("./use-retrieval-search", () => ({
  getRetrievalClient: () => ({ status: statusMock }),
}));

const WORKSPACE = "/workspace/project";

function makeStatus(
  overrides: Partial<RetrievalIndexStatus> = {},
): RetrievalIndexStatus {
  return {
    workspace: WORKSPACE,
    project_root: WORKSPACE,
    mode: "hybrid",
    state: "building",
    files_total: 0,
    files_indexed: 0,
    files_pending: 0,
    files_skipped: 0,
    size_bytes: 0,
    schema_version: 1,
    algo_version: 1,
    embedding_model: null,
    channels: {},
    gitignore: "",
    updated_at: "",
    last_error: null,
    head_changed: false,
    ...overrides,
  };
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await flushMicrotasks();
}

describe("useRetrievalInitializingNotice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    statusMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not probe status until the user sends a message", async () => {
    statusMock.mockResolvedValue(makeStatus());
    renderHook(() => useRetrievalInitializingNotice(WORKSPACE));

    await flushMicrotasks();
    expect(statusMock).not.toHaveBeenCalled();
  });

  it("shows the notice only after a first build stays building for 300s", async () => {
    statusMock.mockResolvedValue(
      makeStatus({ state: "building", files_indexed: 0 }),
    );
    const { result } = renderHook(() =>
      useRetrievalInitializingNotice(WORKSPACE),
    );

    act(() => result.current.notifyUserMessage());
    await flushMicrotasks();
    // Only the initial probe so far; the notice is still hidden.
    expect(statusMock).toHaveBeenCalledTimes(1);
    expect(result.current.visible).toBe(false);

    await advance(RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS);
    // Re-checked status, still building -> notice appears.
    expect(statusMock).toHaveBeenCalledTimes(2);
    expect(result.current.visible).toBe(true);
  });

  it("does not show the notice when the first build finishes within the wait", async () => {
    statusMock
      .mockResolvedValueOnce(
        makeStatus({ state: "building", files_indexed: 0 }),
      )
      .mockResolvedValueOnce(makeStatus({ state: "ready", files_indexed: 8 }));
    const { result } = renderHook(() =>
      useRetrievalInitializingNotice(WORKSPACE),
    );

    act(() => result.current.notifyUserMessage());
    await flushMicrotasks();
    await advance(RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS);

    expect(statusMock).toHaveBeenCalledTimes(2);
    expect(result.current.visible).toBe(false);
  });

  it("hides the notice once the build becomes ready", async () => {
    statusMock.mockResolvedValue(
      makeStatus({ state: "building", files_indexed: 0 }),
    );
    const { result } = renderHook(() =>
      useRetrievalInitializingNotice(WORKSPACE),
    );

    act(() => result.current.notifyUserMessage());
    await flushMicrotasks();
    await advance(RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS);
    expect(result.current.visible).toBe(true);

    // The build reaches ready; the next poll flips the notice off.
    statusMock.mockResolvedValue(
      makeStatus({ state: "ready", files_indexed: 8 }),
    );
    await advance(2_000);
    expect(result.current.visible).toBe(false);
  });

  it("hides when dismissed by the user", async () => {
    statusMock.mockResolvedValue(
      makeStatus({ state: "building", files_indexed: 0 }),
    );
    const { result } = renderHook(() =>
      useRetrievalInitializingNotice(WORKSPACE),
    );

    act(() => result.current.notifyUserMessage());
    await flushMicrotasks();
    await advance(RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS);
    expect(result.current.visible).toBe(true);

    act(() => result.current.dismiss());
    expect(result.current.visible).toBe(false);
  });

  it("never triggers for an incremental build (files_indexed > 0)", async () => {
    statusMock.mockResolvedValue(
      makeStatus({ state: "building", files_indexed: 42 }),
    );
    const { result } = renderHook(() =>
      useRetrievalInitializingNotice(WORKSPACE),
    );

    act(() => result.current.notifyUserMessage());
    await flushMicrotasks();
    await advance(RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS);

    // The first probe rejected it as incremental, so no follow-up probe.
    expect(statusMock).toHaveBeenCalledTimes(1);
    expect(result.current.visible).toBe(false);
  });

  it("restarts the wait on each new message", async () => {
    statusMock.mockResolvedValue(
      makeStatus({ state: "building", files_indexed: 0 }),
    );
    const { result } = renderHook(() =>
      useRetrievalInitializingNotice(WORKSPACE),
    );

    act(() => result.current.notifyUserMessage());
    await flushMicrotasks();
    // Move part-way into the wait, then send again.
    await advance(RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS - 1_000);
    act(() => result.current.notifyUserMessage());
    await flushMicrotasks();

    // The restarted timer must not fire from the old cycle's remainder.
    await advance(1_000);
    expect(result.current.visible).toBe(false);

    // A full delay after the second message does show it.
    await advance(RETRIEVAL_INITIALIZING_NOTICE_DELAY_MS);
    expect(result.current.visible).toBe(true);
  });
});
