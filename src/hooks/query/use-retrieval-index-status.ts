import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RetrievalIndexStatus } from "@openhands/typescript-client/clients";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { useErrorMessageStore } from "#/stores/error-message-store";
import { getRetrievalErrorMessage } from "#/utils/retrieval-error-message";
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

/** How often the settings page re-polls a rebuild that is still running. */
const BUILDING_REFRESH_INTERVAL_MS = 2_000;

/**
 * Default workspace for the settings page when there is no active
 * conversation: the agent server's configured working directory.
 *
 * Falls back to an empty string when no backend is configured so the page
 * renders its input rather than throwing during render.
 */
export function getDefaultRetrievalWorkspace(): string {
  try {
    return getAgentServerClientOptions().workingDir;
  } catch {
    return "";
  }
}

function statusQueryKey(workspace: string) {
  return [...RETRIEVAL_INDEX_STATUS_QUERY_KEY, workspace] as const;
}

/**
 * Poll an index status snapshot for `workspace`.
 *
 * While a rebuild is in flight the server reports `state: "building"`, so the
 * query re-polls on an interval until it settles; otherwise it is a one-shot
 * snapshot the user can refresh by changing the workspace or hitting rebuild.
 */
export function useRetrievalIndexStatus(
  workspace: string | null,
  enabled = true,
) {
  const trimmedWorkspace = workspace?.trim() ?? "";

  const statusQuery = useQuery<RetrievalIndexStatus>({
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

  const { error } = statusQuery;
  useEffect(() => {
    if (!error) return;
    useErrorMessageStore
      .getState()
      .setErrorMessage(getRetrievalErrorMessage(error));
  }, [error]);

  return statusQuery;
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
    onError: (error) =>
      useErrorMessageStore
        .getState()
        .setErrorMessage(getRetrievalErrorMessage(error)),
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
    onError: (error) =>
      useErrorMessageStore
        .getState()
        .setErrorMessage(getRetrievalErrorMessage(error)),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: statusQueryKey(trimmedWorkspace),
      });
    },
  });
}
