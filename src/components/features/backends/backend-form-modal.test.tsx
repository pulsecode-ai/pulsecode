import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendConnectionOptions } from "./backend-form-modal";

// Isolate the manual "add backend" column: the sibling Cloud-login column
// drives an OAuth device flow that is irrelevant to backend-kind selection.
vi.mock("./device-flow-auth", () => ({
  DeviceFlowAuth: () => null,
}));

afterEach(() => {
  vi.clearAllMocks();
});

// PulseCode ships without the hosted OpenHands Cloud backend, so the add /
// onboarding picker hides the cloud OAuth entry point and the `kind=cloud`
// selector option. Manual agent-server (local/self-hosted) stays available.
describe("BackendConnectionOptions — manual backend type", () => {
  it("does not render the cloud kind option for an OpenHands Cloud host", () => {
    render(
      <BackendConnectionOptions
        onConnected={vi.fn()}
        initialManualBackend={{ host: "https://app.all-hands.dev" }}
      />,
    );

    expect(
      screen.queryByTestId("add-backend-kind-option-cloud"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId("add-backend-kind-option-local"),
    ).toBeInTheDocument();
  });

  it("defaults the remaining Type selector to Local for a self-hosted host", () => {
    // A self-hosted OHE on a custom domain is indistinguishable from a local
    // agent-server by host alone, so it must not be auto-classified as Cloud.
    render(
      <BackendConnectionOptions
        onConnected={vi.fn()}
        initialManualBackend={{ host: "https://app.adorable.build.one" }}
      />,
    );

    expect(
      screen.queryByTestId("add-backend-kind-option-cloud"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("add-backend-kind-option-local")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("connects a self-hosted backend as local when the cloud kind is hidden", async () => {
    const onConnected = vi.fn();
    render(
      <BackendConnectionOptions
        onConnected={onConnected}
        initialManualBackend={{
          name: "Adorable Enterprise",
          host: "app.adorable.build.one",
          apiKey: "oh-cloud-key",
        }}
      />,
    );

    expect(
      screen.queryByTestId("add-backend-kind-option-cloud"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("add-backend-submit"));

    await waitFor(() => expect(onConnected).toHaveBeenCalledTimes(1));
    expect(onConnected).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "local",
        name: "Adorable Enterprise",
        host: "https://app.adorable.build.one",
        apiKey: "oh-cloud-key",
      }),
      "manual",
      expect.anything(),
    );
  });
});
