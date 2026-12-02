import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "lucide-react";
import type { RetrievalSearchHit } from "@openhands/typescript-client/clients";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useRetrievalSearch } from "#/hooks/query/use-retrieval-search";
import { openWorkspaceFile } from "#/services/canvas-ui";
import { ConversationTabEmptyState } from "#/components/features/conversation/conversation-tab-empty-state";

/**
 * "Code search" right-panel tab: query the workspace retrieval index and jump
 * to a matching file.
 *
 * This surface is display + orchestration only. Indexing, fusion ranking and
 * every persistence concern live in the agent server / SDK (see the T25 task
 * boundary); the frontend just calls `RetrievalClient.search` and renders the
 * hits it gets back.
 */
function RetrievalTab() {
  const { t } = useTranslation("openhands");
  const { data: conversation } = useActiveConversation();
  const workspace = conversation?.workspace?.working_dir ?? null;
  const { conversationId } = useOptionalConversationId();

  const [draft, setDraft] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");

  const { data, isFetching, isError } = useRetrievalSearch({
    workspace,
    query: submittedQuery,
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQuery(draft.trim());
  };

  const handleClear = () => {
    setDraft("");
    setSubmittedQuery("");
  };

  const handleOpenHit = (hit: RetrievalSearchHit) => {
    // TODO(T25): open the file at `hit.start_line` and highlight the range
    // once the files tab supports line targeting. For now we only open the
    // file, which is enough to inspect the hit manually.
    openWorkspaceFile(hit.path, conversationId);
  };

  const renderBody = () => {
    if (!workspace) {
      return (
        <ConversationTabEmptyState icon={<Search />}>
          {t(I18nKey.RETRIEVAL$NO_WORKSPACE)}
        </ConversationTabEmptyState>
      );
    }

    if (!submittedQuery) {
      return (
        <ConversationTabEmptyState icon={<Search />}>
          {t(I18nKey.RETRIEVAL$HINT)}
        </ConversationTabEmptyState>
      );
    }

    if (isFetching) {
      return (
        <div className="flex items-center justify-center py-8 text-sm text-muted">
          {t(I18nKey.RETRIEVAL$SEARCHING)}
        </div>
      );
    }

    if (isError) {
      return (
        <div className="flex items-center justify-center py-8 text-sm text-danger">
          {t(I18nKey.RETRIEVAL$ERROR)}
        </div>
      );
    }

    if (!data || data.results.length === 0) {
      return (
        <div className="flex items-center justify-center py-8 text-sm text-muted">
          {t(I18nKey.RETRIEVAL$NO_RESULTS)}
        </div>
      );
    }

    return (
      <>
        <div className="flex items-center justify-between px-1 text-xs text-muted">
          <span data-testid="retrieval-result-count">
            {t(I18nKey.RETRIEVAL$RESULT_COUNT, {
              count: data.results.length,
            })}
          </span>
          {data.degraded ? (
            <span
              className="rounded border border-border px-1.5 py-0.5 text-2xs"
              data-testid="retrieval-degraded-badge"
            >
              {t(I18nKey.RETRIEVAL$DEGRADED, { channel: data.degraded })}
            </span>
          ) : null}
        </div>
        <ul className="flex flex-col gap-2" data-testid="retrieval-results">
          {data.results.map((hit) => (
            <li key={hit.chunk_id}>
              <button
                type="button"
                onClick={() => handleOpenHit(hit)}
                data-testid="retrieval-result"
                className={cn(
                  "flex w-full flex-col gap-1 rounded-md border border-border bg-surface-raised p-3 text-left",
                  "transition-colors hover:border-contrast/40 hover:bg-surface-raised",
                  "cursor-pointer",
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-mono text-xs text-content">
                    {hit.path}:{hit.start_line}-{hit.end_line}
                  </span>
                  {hit.symbol ? (
                    <span className="shrink-0 truncate text-2xs text-muted">
                      {hit.symbol}
                    </span>
                  ) : null}
                </div>
                <pre className="whitespace-pre-wrap break-words font-mono text-xs text-muted line-clamp-4">
                  {hit.snippet}
                </pre>
                {hit.sources.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {hit.sources.map((source) => (
                      <span
                        key={source}
                        className="rounded border border-border px-1.5 py-0.5 text-2xs text-tertiary-alt"
                      >
                        {source}
                      </span>
                    ))}
                  </div>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  };

  return (
    <main
      data-testid="retrieval-tab"
      className="flex h-full w-full flex-col gap-3 overflow-y-auto custom-scrollbar-always p-3"
    >
      <form onSubmit={handleSubmit} className="flex items-stretch gap-2">
        <div
          className={cn(
            "relative flex min-w-0 flex-1 items-center",
            "rounded-lg border border-border bg-base-secondary",
            "transition-colors focus-within:border-contrast/40 focus-within:ring-1 focus-within:ring-contrast/20",
          )}
        >
          <Search
            className="ml-3 h-4 w-4 shrink-0 text-tertiary-alt"
            aria-hidden
          />
          <input
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t(I18nKey.RETRIEVAL$PLACEHOLDER)}
            aria-label={t(I18nKey.RETRIEVAL$PLACEHOLDER)}
            data-testid="retrieval-search-input"
            className={cn(
              "min-w-0 flex-1 border-0 bg-transparent outline-none",
              "px-3 py-2 text-sm placeholder:text-tertiary-alt",
              "[&::-webkit-search-cancel-button]:hidden",
            )}
          />
          {draft ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label={t(I18nKey.RETRIEVAL$CLEAR)}
              data-testid="retrieval-search-clear"
              className="mr-2 cursor-pointer rounded p-1 text-tertiary-alt hover:text-content"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
        </div>
        <button
          type="submit"
          disabled={!draft.trim() || !workspace}
          data-testid="retrieval-search-submit"
          className={cn(
            "shrink-0 rounded-lg border border-border px-3 text-sm",
            "bg-contrast text-contrast-foreground transition-opacity",
            !draft.trim() || !workspace
              ? "cursor-not-allowed opacity-50"
              : "cursor-pointer hover:opacity-90",
          )}
        >
          {t(I18nKey.RETRIEVAL$SEARCH)}
        </button>
      </form>
      {renderBody()}
    </main>
  );
}

export default RetrievalTab;
