import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SayHelloStep } from "#/components/features/onboarding/steps/say-hello-step";
import { renderWithProviders } from "../../../test-utils";

const createConversation = vi.hoisted(() => vi.fn());

// Toggled per test to exercise both the local (workspace-picker) and isolated
// (server-managed workspace) launch paths.
const workspaceState = vi.hoisted(() => ({ isolated: false }));

const SELECTED_WORKSPACE = {
  id: "/home/user/pulse-project",
  name: "pulse-project",
  path: "/home/user/pulse-project",
};

vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => ({
    backend: {
      id: "local-backend",
      name: "Local",
      host: "http://localhost:8000",
      kind: "local",
    },
  }),
}));

vi.mock("#/hooks/query/use-conversation-workspace", () => ({
  useConversationWorkspace: () => ({
    isolated: workspaceState.isolated,
    dockerSelectable: false,
    serverInfoLoading: false,
    unsupportedMessage: null,
  }),
}));

// The real form needs the workspaces service and dropdown; the onboarding
// contract is only that confirming a workspace advances to the composer.
vi.mock("#/components/features/home/workspace-selection-form", async () => {
  const React = await import("react");
  return {
    WorkspaceSelectionForm: ({
      onConfirm,
    }: {
      onConfirm: (workspace: typeof SELECTED_WORKSPACE) => void;
    }) =>
      React.createElement(
        "button",
        {
          type: "button",
          "data-testid": "select-onboarding-workspace",
          onClick: () => onConfirm(SELECTED_WORKSPACE),
        },
        "select workspace",
      ),
  };
});

vi.mock(
  "#/components/features/automations/recommended-automations-launcher",
  async () => {
    const React = await import("react");
    return {
      RecommendedAutomationsLauncher: () =>
        React.createElement("div", {
          "data-testid": "recommended-automations-launcher-stub",
        }),
    };
  },
);

vi.mock("#/hooks/mutation/use-create-conversation", () => ({
  useCreateConversation: () => ({
    mutate: createConversation,
    isPending: false,
    isSuccess: false,
  }),
}));

vi.mock("#/hooks/use-is-creating-conversation", () => ({
  useIsCreatingConversation: () => false,
}));

describe("SayHelloStep", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workspaceState.isolated = false;
  });

  it("requires a workspace before sending, then creates the conversation in it", async () => {
    const navigate = vi.fn();
    const onLaunched = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <SayHelloStep
        onBack={vi.fn()}
        onClose={vi.fn()}
        onLaunched={onLaunched}
      />,
      { navigation: { navigate } },
    );

    // Before a workspace is picked there is no composer and nothing is created.
    expect(screen.getByTestId("select-onboarding-workspace")).toBeInTheDocument();
    expect(screen.queryByTestId("onboarding-hello-input")).toBeNull();
    expect(screen.queryByTestId("submit-button")).toBeNull();
    expect(createConversation).not.toHaveBeenCalled();

    await user.click(screen.getByTestId("select-onboarding-workspace"));

    // Confirming the workspace only advances to the composer.
    expect(createConversation).not.toHaveBeenCalled();
    const input = screen.getByTestId(
      "onboarding-hello-input",
    ) as HTMLInputElement;
    expect(input.value).toBe("ONBOARDING$HELLO_DEFAULT_MESSAGE");

    const send = screen.getByTestId("submit-button");
    await user.click(send);

    expect(createConversation).toHaveBeenCalledTimes(1);
    expect(createConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        query: input.value,
        workingDir: SELECTED_WORKSPACE.path,
        requireWorkspace: true,
        entryPoint: "onboarding_say_hello",
      }),
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );

    // Pending state blocks duplicate sends and navigation waits for success.
    expect(screen.getByRole("status")).toHaveTextContent(
      "ONBOARDING$HELLO_LAUNCHING",
    );
    expect(send).toBeDisabled();
    expect(
      screen.getByTestId("submit-button-pending-icon"),
    ).toBeInTheDocument();
    await user.click(send);
    expect(createConversation).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(onLaunched).not.toHaveBeenCalled();

    const callbacks = createConversation.mock.calls[0][1];
    callbacks.onSuccess({ conversation_id: "conversation-123" });

    expect(navigate).toHaveBeenCalledWith("/conversations/conversation-123");
    expect(onLaunched).toHaveBeenCalledTimes(1);
  });

  it("shows an actionable error and allows retry after create fails", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SayHelloStep onBack={vi.fn()} onClose={vi.fn()} onLaunched={vi.fn()} />,
    );

    await user.click(screen.getByTestId("select-onboarding-workspace"));
    await user.click(screen.getByTestId("submit-button"));
    createConversation.mock.calls[0][1].onError(new Error("backend down"));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("ERROR$GENERIC");
    expect(alert).toHaveTextContent("LAUNCH$TRY_AGAIN");
    expect(screen.getByTestId("submit-button")).toBeEnabled();

    await user.click(
      screen.getByRole("button", { name: "LAUNCH$TRY_AGAIN" }),
    );
    expect(createConversation).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("skips the workspace picker on isolated backends", async () => {
    workspaceState.isolated = true;
    const user = userEvent.setup();
    renderWithProviders(
      <SayHelloStep onBack={vi.fn()} onClose={vi.fn()} onLaunched={vi.fn()} />,
    );

    expect(screen.queryByTestId("select-onboarding-workspace")).toBeNull();
    expect(screen.getByTestId("onboarding-hello-input")).toBeInTheDocument();

    await user.click(screen.getByTestId("submit-button"));

    expect(createConversation).toHaveBeenCalledTimes(1);
    expect(createConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        requireWorkspace: false,
        entryPoint: "onboarding_say_hello",
      }),
      expect.anything(),
    );
    // The isolated backend supplies the workspace itself; no host dir is sent.
    expect(createConversation.mock.calls[0][0].workingDir).toBeUndefined();
  });
});