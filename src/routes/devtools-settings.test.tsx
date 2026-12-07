import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OSS_NAV_ITEMS } from "#/constants/settings-nav";
import { RetrievalDebugConflictError } from "#/api/retrieval-debug-service/retrieval-debug-service.api";
import DevtoolsSettingsScreen from "./devtools-settings";

interface StopResult {
  session_id: string;
  started_at: string;
  stopped_at: string;
  state: "stopped" | "expired";
  record_count: number;
  csv: string;
  csv_filename: string;
}

const downloadBlob = vi.hoisted(() => vi.fn());

const hook = vi.hoisted(() => ({
  state: "idle" as "idle" | "recording" | "stopped" | "expired",
  sessionId: null as string | null,
  startedAt: null as string | null,
  remainingSeconds: null as number | null,
  serverRemainingSeconds: null as number | null,
  autoStopDue: false,
  recordCount: 0,
  maxDurationSeconds: 600,
  lastStop: null as StopResult | null,
  isLoadingStatus: false,
  isStarting: false,
  isStopping: false,
  error: null as unknown,
  start: vi.fn(),
  stop: vi.fn(),
  resetSession: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("#/utils/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#/utils/utils")>();
  return { ...actual, downloadBlob: downloadBlob };
});

vi.mock("#/hooks/query/use-retrieval-debug", () => ({
  useRetrievalDebug: () => hook,
}));

function resetHook(overrides: Partial<typeof hook> = {}): void {
  Object.assign(hook, {
    state: "idle",
    sessionId: null,
    startedAt: null,
    remainingSeconds: null,
    serverRemainingSeconds: null,
    autoStopDue: false,
    recordCount: 0,
    maxDurationSeconds: 600,
    lastStop: null,
    isLoadingStatus: false,
    isStarting: false,
    isStopping: false,
    error: null,
  });
  Object.assign(hook, overrides);
  hook.start.mockClear();
  hook.stop.mockClear();
  hook.resetSession.mockClear();
}

const STOP_RESULT: StopResult = {
  session_id: "s1",
  started_at: "2026-12-07T10:00:00+08:00",
  stopped_at: "2026-12-07T10:01:00+08:00",
  state: "stopped",
  record_count: 2,
  csv: "seq,a\n1,b",
  csv_filename: "pulsecode-20261207-100000-log.csv",
};

describe("DevtoolsSettingsScreen", () => {
  beforeEach(() => {
    downloadBlob.mockClear();
    resetHook();
  });

  it("空闲态展示开始按钮，点击触发 start", () => {
    render(<DevtoolsSettingsScreen />);
    fireEvent.click(screen.getByTestId("devtools-start-button"));
    expect(hook.start).toHaveBeenCalledTimes(1);
  });

  it("记录态展示停止按钮与倒计时，点击触发 stop", () => {
    resetHook({ state: "recording", sessionId: "s1", remainingSeconds: 125 });
    render(<DevtoolsSettingsScreen />);
    expect(screen.getByTestId("devtools-remaining").textContent).toBe("02:05");
    fireEvent.click(screen.getByTestId("devtools-stop-button"));
    expect(hook.stop).toHaveBeenCalledTimes(1);
  });

  it("到达 10 分钟自动调用一次 stop", () => {
    resetHook({
      state: "recording",
      sessionId: "s1",
      remainingSeconds: 0,
      autoStopDue: true,
    });
    render(<DevtoolsSettingsScreen />);
    expect(hook.stop).toHaveBeenCalledTimes(1);
  });

  it("停止结果自动下载一次，保存按钮可再次下载", () => {
    resetHook({ state: "stopped", sessionId: "s1", lastStop: STOP_RESULT });
    render(<DevtoolsSettingsScreen />);
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(downloadBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      STOP_RESULT.csv_filename,
    );

    fireEvent.click(screen.getByTestId("devtools-save-csv-button"));
    expect(downloadBlob).toHaveBeenCalledTimes(2);
  });

  it("开始冲突错误映射为对应文案", () => {
    resetHook({
      state: "idle",
      error: new RetrievalDebugConflictError("start", "already recording"),
    });
    render(<DevtoolsSettingsScreen />);
    expect(screen.getByTestId("devtools-error").textContent).toBe(
      "SETTINGS$DEVTOOLS_START_CONFLICT",
    );
  });

  it("过期态展示清除重置按钮，点击调用 resetSession", () => {
    resetHook({ state: "expired", recordCount: 0 });
    render(<DevtoolsSettingsScreen />);
    const button = screen.getByTestId("devtools-reset-button");
    expect(button.textContent).toBe("SETTINGS$DEVTOOLS_RESET_SESSION");
    fireEvent.click(button);
    expect(hook.resetSession).toHaveBeenCalledTimes(1);
  });
});

describe("设置导航", () => {
  it("开发者调试位于菜单最后一项", () => {
    expect(OSS_NAV_ITEMS.at(-1)?.to).toBe("/settings/devtools");
  });
});
