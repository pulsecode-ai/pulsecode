import { describe, expect, it } from "vitest";
import type { OpenHandsEvent } from "#/types/agent-server/core";
import { shouldRenderEvent } from "./should-render-event";

const stateUpdateEvent = (key: string, value: unknown): OpenHandsEvent =>
  ({
    id: "evt-1",
    timestamp: "2026-12-13T00:00:00Z",
    source: "environment",
    kind: "ConversationStateUpdateEvent",
    key,
    value,
  }) as OpenHandsEvent;

describe("incremental index gate events (T12)", () => {
  it("renders the gate notice while tool calls are blocked", () => {
    expect(
      shouldRenderEvent(
        stateUpdateEvent("retrieval_index_gate", { state: "waiting" }),
      ),
    ).toBe(true);
  });

  it("hides the notice once the build ended", () => {
    expect(
      shouldRenderEvent(
        stateUpdateEvent("retrieval_index_gate", { state: "resumed" }),
      ),
    ).toBe(false);
  });

  it("keeps other state updates hidden", () => {
    expect(shouldRenderEvent(stateUpdateEvent("full_state", {}))).toBe(false);
  });

  it("keeps the active goal banner out of the timeline", () => {
    expect(
      shouldRenderEvent(
        stateUpdateEvent("goal", {
          active: true,
          status: "running",
          iteration: 0,
          max_iterations: 5,
          objective: "obj",
          verdict: null,
        }),
      ),
    ).toBe(false);
  });
});
