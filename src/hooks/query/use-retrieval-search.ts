import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { RetrievalClient } from "@openhands/typescript-client";
import type {
  RetrievalSearchMode,
  RetrievalSearchResponse,
} from "@openhands/typescript-client/clients";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { useErrorMessageStore } from "#/stores/error-message-store";
import { getRetrievalErrorMessage } from "#/utils/retrieval-error-message";

/** Root of every retrieval search cache entry (workspace/query/mode/topK follow). */
export const RETRIEVAL_SEARCH_QUERY_KEY = ["retrieval", "search"] as const;

/**
 * Build the retrieval client against the currently active agent server.
 *
 * Credentials and host come from {@link getAgentServerClientOptions}, the same
 * source every other `@openhands/typescript-client` consumer uses, so the
 * retrieval panel honours the same backend/auth resolution as the rest of the
 * canvas (including locally registered backends).
 */
export function getRetrievalClient(): RetrievalClient {
  return new RetrievalClient(getAgentServerClientOptions());
}

export interface UseRetrievalSearchOptions {
  /** Conversation working directory (absolute path) to search in. */
  workspace: string | null | undefined;
  /** Raw user query; trimmed before it is sent. */
  query: string;
  /** Fusion channel; defaults to the server's hybrid mode. */
  mode?: RetrievalSearchMode;
  /** Maximum hits to request (server accepts 1-50, default 10). */
  topK?: number;
  /** Extra gate on top of the workspace/query checks. */
  enabled?: boolean;
}

/**
 * Run a fused retrieval query against a workspace index.
 *
 * The query is disabled until both a workspace and a non-empty query exist, so
 * the panel can render the empty state without issuing a request. The last
 * successful response stays cached per workspace/query pair, which keeps
 * re-selecting the tab instant.
 */
export function useRetrievalSearch({
  workspace,
  query,
  mode = "hybrid",
  topK = 20,
  enabled = true,
}: UseRetrievalSearchOptions) {
  const trimmedQuery = query.trim();

  const searchQuery = useQuery<RetrievalSearchResponse>({
    queryKey: [
      ...RETRIEVAL_SEARCH_QUERY_KEY,
      workspace,
      trimmedQuery,
      mode,
      topK,
    ],
    queryFn: () =>
      getRetrievalClient().search({
        workspace: workspace as string,
        query: trimmedQuery,
        mode,
        top_k: topK,
      }),
    enabled: enabled && !!workspace && trimmedQuery.length > 0,
    retry: false,
    staleTime: 30_000,
    meta: { disableToast: true },
  });

  const { error } = searchQuery;
  useEffect(() => {
    if (!error) return;
    useErrorMessageStore
      .getState()
      .setErrorMessage(getRetrievalErrorMessage(error));
  }, [error]);

  return searchQuery;
}
