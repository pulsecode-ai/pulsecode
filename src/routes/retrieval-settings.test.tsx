import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import SettingsService from "#/api/settings-service/settings-service.api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { RetrievalIndexStatusDetailed } from "#/hooks/query/use-retrieval-index-status";
import RetrievalSettingsScreen from "./retrieval-settings";

/**
 * Inline translations for keys whose rendered text this suite asserts on;
 * other keys fall back to the raw key like the global i18n mock.
 */
const inlineTranslations = vi.hoisted(() => ({
  RETRIEVAL$SETTINGS_VECTOR_PENDING_VALUE:
    "ready ({{count}} files awaiting vector embedding)",
}));

vi.mock("#/api/settings-service/settings-service.api", () => ({
  default: {
    getEmbeddingKeyIsSet: vi.fn().mockResolvedValue(false),
    saveEmbeddingApiKey: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string | number>) => {
      const template = (inlineTranslations as Record<string, string>)[key];
      if (!template) return key;
      return params
        ? template.replace(/{{\s*(\w+)\s*}}/g, (_: string, name: string) =>
            String(params[name] ?? ""),
          )
        : template;
    },
  }),
}));

const mockState = vi.hoisted(() => ({
  status: {
    workspace: "/work/proj",
    project_root: "/work/proj",
    mode: "git",
    state: "absent",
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
    vector_failed_count: 0,
    last_vector_error: null,
  } as RetrievalIndexStatusDetailed,
  statusLoading: false,
  statusError: false,
  statusRefetch: vi.fn(),
  resolveData: {
    project_root: "/work/proj",
    mode: "git",
    registered: ["/work/proj"],
    exists: true,
    is_git: true,
  } as {
    project_root: string;
    mode: string;
    registered: string[];
    exists: boolean;
    is_git: boolean;
  } | null,
  resolveLoading: false,
  resolveError: false,
  resolveErrorValue: new Error("resolve failed"),
  resolveCalls: [] as string[],
  ensureMutate: vi.fn(),
  ensurePending: false,
  rebuildMutate: vi.fn(),
  cancelMutate: vi.fn(),
}));

vi.mock("#/hooks/use-debounce", () => ({
  useDebounce: <T,>(value: T) => value,
}));

vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: () => ({
    data: { workspace: { working_dir: "/work/proj" } },
  }),
}));

vi.mock("#/hooks/query/use-local-workspaces", () => ({
  useLocalWorkspaces: () => ({
    data: {
      workspaces: [{ id: "ws-1", name: "Proj", path: "/work/proj" }],
      workspaceParents: [],
    },
  }),
}));

vi.mock("#/hooks/query/use-retrieval-index-status", () => ({
  getDefaultRetrievalWorkspace: () => "/work/proj",
  useRetrievalIndexStatus: () => ({
    data: mockState.status,
    isLoading: mockState.statusLoading,
    isError: mockState.statusError,
    refetch: mockState.statusRefetch,
  }),
  useRetrievalResolve: (workspace: string) => {
    mockState.resolveCalls.push(workspace);
    return {
      data: mockState.resolveData ?? undefined,
      isLoading: mockState.resolveLoading,
      isError: mockState.resolveError,
      error: mockState.resolveErrorValue,
    };
  },
  useRetrievalEnsure: () => ({
    mutate: mockState.ensureMutate,
    isPending: mockState.ensurePending,
  }),
  useRetrievalRebuild: () => ({
    mutate: mockState.rebuildMutate,
    isPending: false,
  }),
  useRetrievalCancel: () => ({
    mutate: mockState.cancelMutate,
    isPending: false,
  }),
}));

vi.mock("#/components/features/settings/settings-dropdown-input", () => ({
  SettingsDropdownInput: ({
    testId,
    items,
    selectedKey,
    onSelectionChange,
    onInputChange,
    placeholder,
  }: {
    testId: string;
    items: { key: string; label: string }[];
    selectedKey?: string;
    onSelectionChange?: (key: string | null) => void;
    onInputChange?: (value: string) => void;
    placeholder?: string;
  }) => (
    <div>
      <input
        data-testid={testId}
        placeholder={placeholder}
        onChange={(event) => onInputChange?.(event.target.value)}
      />
      <select
        data-testid={`${testId}-select`}
        value={selectedKey ?? ""}
        onChange={(event) =>
          onSelectionChange?.(event.target.value ? event.target.value : null)
        }
      >
        <option value="">--</option>
        {items.map((item) => (
          <option key={item.key} value={item.key}>
            {item.label}
          </option>
        ))}
      </select>
    </div>
  ),
}));

function Wrapper({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function renderScreen() {
  return render(<RetrievalSettingsScreen />, { wrapper: Wrapper });
}

describe("retrieval settings screen", () => {
  beforeEach(() => {
    mockState.status = {
      ...mockState.status,
      state: "absent",
      phase: null,
      vector_failed_count: 0,
      last_vector_error: null,
    };
    mockState.statusLoading = false;
    mockState.statusError = false;
    mockState.resolveData = {
      project_root: "/work/proj",
      mode: "git",
      registered: ["/work/proj"],
      exists: true,
      is_git: true,
    };
    mockState.resolveLoading = false;
    mockState.resolveError = false;
    mockState.resolveCalls.length = 0;
    mockState.ensurePending = false;
    mockState.ensureMutate.mockReset();
    mockState.rebuildMutate.mockReset();
    mockState.cancelMutate.mockReset();
    mockState.statusRefetch.mockReset();
  });

  function selectWorkspace(id = "ws-1") {
    fireEvent.change(screen.getByTestId("retrieval-workspace-input-select"), {
      target: { value: id },
    });
  }

  it("renders the registered workspaces in the dropdown", () => {
    renderScreen();
    expect(screen.getByText("Proj — /work/proj")).toBeInTheDocument();
  });

  it("starts with no workspace selected so the user picks one", () => {
    renderScreen();
    expect(
      screen.getByTestId("retrieval-workspace-empty-hint"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("retrieval-status-state"),
    ).not.toBeInTheDocument();
  });

  it("resolves the selected workspace and shows the normalization hint", async () => {
    renderScreen();
    selectWorkspace();
    await waitFor(() => expect(mockState.resolveCalls).toContain("ws-1"));
    expect(screen.getByTestId("retrieval-resolve-hint")).toBeInTheDocument();
  });

  it("sends a typed absolute path to resolve and notes the normalized root", async () => {
    renderScreen();

    fireEvent.change(screen.getByTestId("retrieval-workspace-input"), {
      target: { value: "/work/proj/sub" },
    });

    await waitFor(() =>
      expect(mockState.resolveCalls).toContain("/work/proj/sub"),
    );
    expect(
      screen.getByTestId("retrieval-resolve-normalized"),
    ).toBeInTheDocument();
  });

  it("shows an inline resolve error without blocking the status view", () => {
    mockState.resolveError = true;
    renderScreen();
    selectWorkspace();

    expect(screen.getByTestId("retrieval-resolve-error")).toBeInTheDocument();
    // The status panel still renders alongside the resolve error.
    expect(screen.getByTestId("retrieval-status-state")).toBeInTheDocument();
  });

  it("triggers a background build when the index is absent", async () => {
    mockState.status = { ...mockState.status, state: "absent" };
    renderScreen();
    selectWorkspace();

    await waitFor(() =>
      expect(screen.getByTestId("retrieval-ensure-button")).not.toBeDisabled(),
    );
    fireEvent.click(screen.getByTestId("retrieval-ensure-button"));
    expect(mockState.ensureMutate).toHaveBeenCalledTimes(1);
  });

  it("shows the build phase while the index is building", async () => {
    mockState.status = {
      ...mockState.status,
      state: "building",
      phase: "embedding",
      files_total: 100,
      files_indexed: 40,
    };
    renderScreen();
    selectWorkspace();
    await waitFor(() =>
      expect(screen.getByTestId("retrieval-status-phase")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("retrieval-status-phase").textContent).not.toBe(
      "",
    );
  });

  it("warns about files awaiting vector embedding when ready with pending counts", async () => {
    mockState.status = {
      ...mockState.status,
      state: "ready",
      vector_failed_count: 3,
      last_vector_error: "embedding endpoint timed out",
    };
    renderScreen();
    selectWorkspace();

    const pending = await screen.findByTestId(
      "retrieval-status-vector-pending",
    );
    expect(pending.textContent).toContain("3");
    expect(pending.getAttribute("title")).toBe("embedding endpoint timed out");
  });

  it("hides the vector pending hint when no files are awaiting embedding", async () => {
    mockState.status = { ...mockState.status, state: "ready" };
    renderScreen();
    selectWorkspace();

    expect(
      screen.queryByTestId("retrieval-status-vector-pending"),
    ).not.toBeInTheDocument();
  });

  it("disables the build button while the index is building", async () => {
    mockState.status = { ...mockState.status, state: "building" };
    renderScreen();
    selectWorkspace();

    await waitFor(() =>
      expect(screen.getByTestId("retrieval-ensure-button")).toBeDisabled(),
    );
    // The cancel button is available for an in-flight build.
    expect(screen.getByTestId("retrieval-cancel-button")).not.toBeDisabled();
  });

  it("disables the build button when the typed path does not exist", async () => {
    mockState.resolveData = {
      project_root: "/work/missing",
      mode: "plain",
      registered: [],
      exists: false,
      is_git: false,
    };
    renderScreen();
    selectWorkspace();

    await waitFor(() =>
      expect(screen.getByTestId("retrieval-ensure-button")).toBeDisabled(),
    );
  });

  it("shows the embedding key as unconfigured by default and saves a new key", async () => {
    vi.mocked(SettingsService.getEmbeddingKeyIsSet).mockResolvedValue(false);
    vi.mocked(SettingsService.saveEmbeddingApiKey).mockResolvedValue(true);
    renderScreen();

    await waitFor(() =>
      expect(screen.getByTestId("retrieval-embedding-state")).toHaveTextContent(
        "RETRIEVAL$SETTINGS_EMBEDDING_STATE_UNSET",
      ),
    );

    fireEvent.change(screen.getByTestId("retrieval-embedding-input"), {
      target: { value: "sk-embedding-test" },
    });
    fireEvent.click(screen.getByTestId("retrieval-embedding-save"));

    await waitFor(() =>
      expect(
        screen.getByTestId("retrieval-embedding-feedback"),
      ).toHaveTextContent("RETRIEVAL$SETTINGS_EMBEDDING_SAVED"),
    );
    expect(SettingsService.saveEmbeddingApiKey).toHaveBeenCalledWith(
      "sk-embedding-test",
    );
    await waitFor(() =>
      expect(screen.getByTestId("retrieval-embedding-state")).toHaveTextContent(
        "RETRIEVAL$SETTINGS_EMBEDDING_STATE_SET",
      ),
    );
  });

  it("shows a failure hint when saving the embedding key fails", async () => {
    vi.mocked(SettingsService.getEmbeddingKeyIsSet).mockResolvedValue(false);
    vi.mocked(SettingsService.saveEmbeddingApiKey).mockResolvedValue(false);
    renderScreen();
    await waitFor(() =>
      expect(screen.getByTestId("retrieval-embedding-state")).toHaveTextContent(
        "RETRIEVAL$SETTINGS_EMBEDDING_STATE_UNSET",
      ),
    );

    fireEvent.change(screen.getByTestId("retrieval-embedding-input"), {
      target: { value: "sk-embedding-test" },
    });
    fireEvent.click(screen.getByTestId("retrieval-embedding-save"));

    await waitFor(() =>
      expect(
        screen.getByTestId("retrieval-embedding-feedback"),
      ).toHaveTextContent("RETRIEVAL$SETTINGS_EMBEDDING_SAVE_FAILED"),
    );
  });

  it("keeps the embedding state unknown when the server omits the flag", () => {
    vi.mocked(SettingsService.getEmbeddingKeyIsSet).mockResolvedValue(null);
    renderScreen();

    expect(screen.getByTestId("retrieval-embedding-state")).toHaveTextContent(
      "RETRIEVAL$SETTINGS_EMBEDDING_STATE_UNKNOWN",
    );
  });
});
