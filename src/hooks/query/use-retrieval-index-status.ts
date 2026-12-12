import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RetrievalIndexStatus } from "@openhands/typescript-client/clients";

import { useErrorMessageStore } from "#/stores/error-message-store";
import { describeRetrievalError } from "#/utils/retrieval-error-classification";
import {
  getRetrievalClient,
  RETRIEVAL_SEARCH_QUERY_KEY,
} from "./use-retrieval-search";

/** Root of every index-status cache entry (workspace path follows). */
export const RETRIEVAL_INDEX_STATUS_QUERY_KEY = [
  "retrieval",
  "index",
  "status",
] as const;

/** Root of every workspace-resolve cache entry (workspace path follows). */
export const RETRIEVAL_RESOLVE_QUERY_KEY = [
  "retrieval",
  "index",
  "resolve",
] as const;

/** How often the settings page re-polls a rebuild that is still running. */
const BUILDING_REFRESH_INTERVAL_MS = 2_000;

/**
 * Read-only project-root resolution for a workspace id or absolute path.
 *
 * Temporary type bridge for T38: T37 adds the `GET /api/retrieval/index/resolve`
 * endpoint and the matching client method. Remove this declaration (and the
 * extension cast below) once T37 merges and the generated client exports it.
 */
export interface RetrievalResolveResult {
  project_root: string;
  mode: string;
  registered: string[];
  exists: boolean;
  is_git: boolean;
}

/**
 * Index status plus the build-timeline fields T37 adds to the client type and
 * the vector-repair fields T07 adds.
 *
 * Temporary bridge: remove once T07 merges these fields into
 * `RetrievalIndexStatus` from `@openhands/typescript-client`.
 */
export type RetrievalIndexStatusDetailed = RetrievalIndexStatus & {
  first_build?: boolean;
  building_since?: string | null;
  phase?: string | null;
  /** Files whose vector embedding still needs to be backfilled. */
  vector_failed_count?: number;
  /** Embedding retry attempts for the pending files. */
  vector_retry_attempts?: number;
  /** Latest embedding failure, for the ops-page tooltip. */
  last_vector_error?: string | null;
};

/** Temporary bridge for the `background` flag T37 adds to `ensure`. */
interface RetrievalEnsureBackgroundRequest {
  workspace: string;
  background?: boolean;
  force?: boolean;
}

/** Methods T37 adds to `RetrievalClient`; absent from the pinned client today. */
interface RetrievalClientExtensions {
  resolve(workspace: string): Promise<RetrievalResolveResult>;
  ensure(request: RetrievalEnsureBackgroundRequest): Promise<unknown>;
}

/**
 * @deprecated T38 depends on T37: the pinned client may not declare
 * `resolve()` or `ensure({ background })` yet. Cast through a minimal extension
 * type so the settings page compiles and calls them. Remove this cast and the
 * interfaces above once T37 merges and the generated client exposes them.
 */
function getRetrievalClientExtensions(): RetrievalClientExtensions {
  return getRetrievalClient() as unknown as RetrievalClientExtensions;
}

/**
 * Default workspace for the settings page when there is no active
 * conversation: the agent server's configured working directory.
 *
 * Falls back to an empty string when no backend is configured so the page
 * renders its input rather than throwing during render.
 */
export function getDefaultRetrievalWorkspace(): string {
  // Start with no workspace selected. The conversation working dir and the
  // agent server working dir are ephemeral, non-project directories that the
  // backend rejects with NEEDS_PROJECT_DIR; the settings page must not
  // pre-fill them. The user explicitly picks a project workspace instead.
  return "";
}

function statusQueryKey(workspace: string) {
  return [...RETRIEVAL_INDEX_STATUS_QUERY_KEY, workspace] as const;
}

function resolveQueryKey(workspace: string) {
  return [...RETRIEVAL_RESOLVE_QUERY_KEY, workspace] as const;
}

/**
 * Poll an index status snapshot for `workspace`.
 *
 * While a rebuild or a background ensure is in flight the server reports
 * `state: "building"`, so the query re-polls on an interval until it settles;
 * otherwise it is a one-shot snapshot the user can refresh by changing the
 * workspace or hitting rebuild.
 */
export function useRetrievalIndexStatus(
  workspace: string | null,
  enabled = true,
) {
  const trimmedWorkspace = workspace?.trim() ?? "";

  const statusQuery = useQuery<RetrievalIndexStatusDetailed>({
    queryKey: statusQueryKey(trimmedWorkspace),
    queryFn: () => getRetrievalClient().status(trimmedWorkspace),
    enabled: enabled && trimmedWorkspace.length > 0,
    retry: false,
    staleTime: 5_000,
    meta: { disableToast: true },
    refetchInterval: (query) =>
      query.state.data?.state === "building"
        ? BUILDING_REFRESH_INTERVAL_MS
        : false,
  });

  // Status errors stay on this query and render inline on the settings page;
  // they must never spill into the global error banner (a transient 409 from a
  // not-yet-selected/invalid workspace would otherwise leave a stale
  // "internal error" banner even after a valid workspace is selected).
  return statusQuery;
}

/**
 * Resolve `workspace` to its project root without opening or creating an index.
 *
 * The settings page uses this only for the inline "will index <root>" hint, so a
 * resolve failure must never block the status view: errors stay on this query
 * (rendered inline) instead of the global banner.
 */
export function useRetrievalResolve(workspace: string | null, enabled = true) {
  const trimmedWorkspace = workspace?.trim() ?? "";

  return useQuery<RetrievalResolveResult>({
    queryKey: resolveQueryKey(trimmedWorkspace),
    queryFn: () => getRetrievalClientExtensions().resolve(trimmedWorkspace),
    enabled: enabled && trimmedWorkspace.length > 0,
    retry: false,
    staleTime: 30_000,
    meta: { disableToast: true },
  });
}

/**
 * Trigger a background `ensure` (build the index if it is absent/stale).
 *
 * The request returns as soon as the server accepts the build; the status query
 * then re-polls because the index reports `state: "building"` until it settles.
 */
export function useRetrievalEnsure(workspace: string) {
  const queryClient = useQueryClient();
  const trimmedWorkspace = workspace.trim();

  return useMutation({
    mutationFn: () =>
      getRetrievalClientExtensions().ensure({
        workspace: trimmedWorkspace,
        background: true,
      }),
    meta: { disableToast: true },
    onError: (error) => {
      const view = describeRetrievalError(error);
      useErrorMessageStore
        .getState()
        .setErrorMessage(
          view.message,
          "conversation",
          view.code,
          view.classification,
          view.errorId,
        );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: statusQueryKey(trimmedWorkspace),
      });
      void queryClient.invalidateQueries({
        queryKey: resolveQueryKey(trimmedWorkspace),
      });
      void queryClient.invalidateQueries({
        queryKey: RETRIEVAL_SEARCH_QUERY_KEY,
      });
    },
  });
}

/**
 * Start a background rebuild for `workspace`.
 *
 * `cancel_if_running` lets the button replace an in-flight rebuild instead of
 * surfacing the server's 409; the status query then re-polls until it settles.
 */
export function useRetrievalRebuild(workspace: string) {
  const queryClient = useQueryClient();
  const trimmedWorkspace = workspace.trim();

  return useMutation({
    mutationFn: () =>
      getRetrievalClient().rebuild({
        workspace: trimmedWorkspace,
        cancel_if_running: true,
      }),
    meta: { disableToast: true },
    onError: (error) => {
      const view = describeRetrievalError(error);
      useErrorMessageStore
        .getState()
        .setErrorMessage(
          view.message,
          "conversation",
          view.code,
          view.classification,
          view.errorId,
        );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: statusQueryKey(trimmedWorkspace),
      });
      void queryClient.invalidateQueries({
        queryKey: RETRIEVAL_SEARCH_QUERY_KEY,
      });
    },
  });
}

/** Request cancellation of an in-flight rebuild for `workspace`. */
export function useRetrievalCancel(workspace: string) {
  const queryClient = useQueryClient();
  const trimmedWorkspace = workspace.trim();

  return useMutation({
    mutationFn: () => getRetrievalClient().cancel(trimmedWorkspace),
    meta: { disableToast: true },
    onError: (error) => {
      const view = describeRetrievalError(error);
      useErrorMessageStore
        .getState()
        .setErrorMessage(
          view.message,
          "conversation",
          view.code,
          view.classification,
          view.errorId,
        );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: statusQueryKey(trimmedWorkspace),
      });
    },
  });
}
