import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Key,
} from "react";
import { useTranslation } from "react-i18next";
import { CircleHelp, Database } from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import { useDebounce } from "#/hooks/use-debounce";
import { useLocalWorkspaces } from "#/hooks/query/use-local-workspaces";
import {
  useRetrievalCancel,
  useRetrievalEnsure,
  useRetrievalIndexStatus,
  useRetrievalRebuild,
  useRetrievalResolve,
} from "#/hooks/query/use-retrieval-index-status";
import { SettingsDropdownInput } from "#/components/features/settings/settings-dropdown-input";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ErrorMessageBanner } from "#/components/features/chat/error-message-banner";
import { useErrorMessageStore } from "#/stores/error-message-store";
import { getRetrievalErrorMessage } from "#/utils/retrieval-error-message";
import { describeRetrievalError } from "#/utils/retrieval-error-classification";
import SettingsService from "#/api/settings-service/settings-service.api";

const BUILD_PHASE_I18N_KEYS: Record<string, I18nKey> = {
  enumerating: I18nKey.RETRIEVAL$SETTINGS_PHASE_ENUMERATING,
  hashing: I18nKey.RETRIEVAL$SETTINGS_PHASE_HASHING,
  embedding: I18nKey.RETRIEVAL$SETTINGS_PHASE_EMBEDDING,
  lexical: I18nKey.RETRIEVAL$SETTINGS_PHASE_LEXICAL,
  finalizing: I18nKey.RETRIEVAL$SETTINGS_PHASE_FINALIZING,
};

/**
 * Settings page for the workspace retrieval index: pick a registered workspace
 * (or type an absolute path), see where it resolves, inspect the index state,
 * file counts, fusion mode, per-channel availability and the last error, and
 * build / rebuild / cancel the index.
 *
 * The workspace defaults to the active conversation's working directory and
 * falls back to the agent server's configured working directory, so the page
 * is usable outside a conversation too. The dropdown selects a registered
 * workspace by id (the server resolves ids); a typed absolute path is sent
 * as-is so unregistered directories can still be indexed.
 */
function HelpHint({ text, testId }: { text: string; testId: string }) {
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      data-testid={testId}
      className="absolute -right-1.5 -top-1.5 flex size-4 items-center justify-center rounded-full bg-surface-raised text-muted shadow-sm hover:text-content"
    >
      <CircleHelp className="size-3.5" aria-hidden />
    </span>
  );
}

function RetrievalSettingsScreen() {
  const { t } = useTranslation("openhands");

  const { data: workspacesData } = useLocalWorkspaces();
  const workspaces = useMemo(
    () => workspacesData?.workspaces ?? [],
    [workspacesData],
  );

  // `selectedKey` is a registered workspace id (or a resolved default path that
  // is not registered yet); `customPath` holds a typed absolute path. The
  // effective identifier sent to the server is `selectedKey ?? customPath`.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [customPath, setCustomPath] = useState<string>("");
  const workspace = selectedKey ?? customPath;
  const debouncedWorkspace = useDebounce(workspace, 500);

  // ComboBox fires `onInputChange` with the item label when an option is picked.
  // Remember that echo so it is not mistaken for a typed path.
  const selectedLabelRef = useRef<string | null>(null);

  const items = useMemo(() => {
    const base = workspaces.map((w) => ({
      key: w.id,
      label: `${w.name} — ${w.path}`,
    }));
    if (selectedKey && !base.some((item) => item.key === selectedKey)) {
      // Surface a default/entered path that is not a registered workspace as an
      // item so the dropdown can display it as the selected value.
      base.push({ key: selectedKey, label: selectedKey });
    }
    return base;
  }, [workspaces, selectedKey]);

  const selectedWorkspace = useMemo(
    () => workspaces.find((w) => w.id === selectedKey),
    [workspaces, selectedKey],
  );
  const rawWorkspaceText = selectedWorkspace?.path ?? selectedKey ?? customPath;

  const handleSelectionChange = useCallback(
    (key: Key | null) => {
      const id = key ? String(key) : null;
      const item = items.find((candidate) => candidate.key === id);
      selectedLabelRef.current = item?.label ?? null;
      setSelectedKey(id);
      setCustomPath("");
    },
    [items],
  );

  const handleInputChange = useCallback((value: string) => {
    if (
      selectedLabelRef.current !== null &&
      value === selectedLabelRef.current
    ) {
      // Selection echo, not typing: keep the selected id.
      return;
    }
    setSelectedKey(null);
    setCustomPath(value);
  }, []);

  const {
    data: status,
    isLoading,
    isError,
    error: statusError,
    refetch,
  } = useRetrievalIndexStatus(debouncedWorkspace);

  const resolveQuery = useRetrievalResolve(debouncedWorkspace);

  const { mutate: rebuild, isPending: isRebuilding } =
    useRetrievalRebuild(debouncedWorkspace);
  const { mutate: ensure, isPending: isEnsuring } =
    useRetrievalEnsure(debouncedWorkspace);
  const { mutate: cancel, isPending: isCancelling } =
    useRetrievalCancel(debouncedWorkspace);

  const {
    errorMessage,
    errorCode,
    errorClassification,
    errorId,
    removeErrorMessage,
  } = useErrorMessageStore();

  const isBuilding = status?.state === "building";
  const canEnsure = status?.state === "absent" || status?.state === "stale";
  const resolveMissing = resolveQuery.data?.exists === false;
  const isResolveError = resolveQuery.isError;

  const [embeddingKeyIsSet, setEmbeddingKeyIsSet] = useState<boolean | null>(
    null,
  );
  const [embeddingKeyValue, setEmbeddingKeyValue] = useState("");
  const [isSavingEmbeddingKey, setIsSavingEmbeddingKey] = useState(false);
  const [embeddingSaveFeedback, setEmbeddingSaveFeedback] = useState<{
    ok: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    SettingsService.getEmbeddingKeyIsSet().then((value) => {
      if (!cancelled) setEmbeddingKeyIsSet(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveEmbeddingKey = useCallback(async () => {
    setIsSavingEmbeddingKey(true);
    setEmbeddingSaveFeedback(null);
    try {
      const trimmed = embeddingKeyValue.trim();
      const saved = await SettingsService.saveEmbeddingApiKey(
        trimmed.length > 0 ? trimmed : null,
      );
      if (saved) {
        setEmbeddingKeyIsSet(trimmed.length > 0);
        setEmbeddingKeyValue("");
        setEmbeddingSaveFeedback({ ok: true });
      } else {
        setEmbeddingSaveFeedback({ ok: false });
      }
    } catch {
      setEmbeddingSaveFeedback({ ok: false });
    } finally {
      setIsSavingEmbeddingKey(false);
    }
  }, [embeddingKeyValue]);

  const resolveErrorText = (() => {
    if (!isResolveError) return null;
    const raw = getRetrievalErrorMessage(resolveQuery.error);
    const knownValues = Object.values(I18nKey) as string[];
    return knownValues.includes(raw) ? t(raw as I18nKey) : raw;
  })();

  const statusErrorView = isError ? describeRetrievalError(statusError) : null;

  const channelEntries = Object.entries(status?.channels ?? {});
  const channelText =
    channelEntries.length > 0
      ? channelEntries.map(([name, state]) => `${name}: ${state}`).join(", ")
      : "—";

  return (
    <div
      data-testid="retrieval-settings-screen"
      className="flex flex-col gap-6"
    >
      {/* This page renders outside the conversation shell, so it shows the
        same global banner the chat composer uses for request failures. */}
      {errorMessage ? (
        <ErrorMessageBanner
          message={errorMessage}
          code={errorCode}
          classification={errorClassification}
          errorId={errorId}
          onDismiss={removeErrorMessage}
        />
      ) : null}

      <div className="flex flex-col gap-2">
        <SettingsDropdownInput
          testId="retrieval-workspace-input"
          name="retrieval-workspace"
          label={t(I18nKey.RETRIEVAL$SETTINGS_WORKSPACE)}
          items={items}
          selectedKey={selectedKey ?? undefined}
          allowsCustomValue
          isClearable
          placeholder={t(
            I18nKey.RETRIEVAL$SETTINGS_WORKSPACE_SELECT_PLACEHOLDER,
          )}
          onSelectionChange={handleSelectionChange}
          onInputChange={handleInputChange}
          startContent={<Database className="size-4 shrink-0" aria-hidden />}
        />

        {debouncedWorkspace ? (
          <div
            className="flex flex-col gap-0.5"
            data-testid="retrieval-resolve-status"
          >
            {resolveQuery.isLoading ? (
              <p className="text-xs text-muted">
                {t(I18nKey.RETRIEVAL$SETTINGS_RESOLVE_LOADING)}
              </p>
            ) : isResolveError ? (
              <p
                className="text-xs text-danger break-words"
                data-testid="retrieval-resolve-error"
              >
                {resolveErrorText}
              </p>
            ) : resolveQuery.data ? (
              <>
                <p
                  className="text-xs text-muted break-words"
                  data-testid="retrieval-resolve-hint"
                >
                  {t(I18nKey.RETRIEVAL$SETTINGS_RESOLVE_HINT, {
                    root: resolveQuery.data.project_root,
                    mode: resolveQuery.data.mode,
                  })}
                </p>
                {resolveMissing ? (
                  <p
                    className="text-xs text-warning break-words"
                    data-testid="retrieval-resolve-missing"
                  >
                    {t(I18nKey.RETRIEVAL$SETTINGS_RESOLVE_MISSING)}
                  </p>
                ) : rawWorkspaceText &&
                  rawWorkspaceText !== resolveQuery.data.project_root ? (
                  <p
                    className="text-xs text-muted break-words"
                    data-testid="retrieval-resolve-normalized"
                  >
                    {t(I18nKey.RETRIEVAL$SETTINGS_RESOLVE_NORMALIZED, {
                      root: resolveQuery.data.project_root,
                    })}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <section className="rounded-md border border-border bg-surface-raised p-4">
        {!debouncedWorkspace ? (
          <p
            className="text-sm text-muted"
            data-testid="retrieval-workspace-empty-hint"
          >
            {t(I18nKey.RETRIEVAL$SETTINGS_WORKSPACE_SELECT_PLACEHOLDER)}
          </p>
        ) : isLoading ? (
          <p className="text-sm text-muted">…</p>
        ) : isError && statusErrorView ? (
          <div
            className="flex flex-col gap-1"
            data-testid="retrieval-status-error"
          >
            <ErrorMessageBanner
              message={statusErrorView.message}
              code={statusErrorView.code}
              classification={statusErrorView.classification}
              errorId={statusErrorView.errorId}
            />
          </div>
        ) : status ? (
          <div className="grid gap-3">
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted">
                  {t(I18nKey.RETRIEVAL$SETTINGS_STATE)}
                </dt>
                <dd
                  data-testid="retrieval-status-state"
                  className="font-mono text-sm text-content"
                >
                  {status.state}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted">
                  {t(I18nKey.RETRIEVAL$SETTINGS_MODE)}
                </dt>
                <dd
                  data-testid="retrieval-status-mode"
                  className="font-mono text-sm text-content"
                >
                  {status.mode}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted">
                  {t(I18nKey.RETRIEVAL$SETTINGS_FILES)}
                </dt>
                <dd
                  data-testid="retrieval-status-files"
                  className="font-mono text-sm text-content"
                >
                  {t(I18nKey.RETRIEVAL$SETTINGS_FILES_VALUE, {
                    indexed: status.files_indexed,
                    total: status.files_total,
                  })}
                </dd>
              </div>
              {status.state === "building" && status.phase ? (
                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted">
                    {t(I18nKey.RETRIEVAL$SETTINGS_PHASE)}
                  </dt>
                  <dd
                    data-testid="retrieval-status-phase"
                    className="font-mono text-sm text-content"
                  >
                    {BUILD_PHASE_I18N_KEYS[status.phase]
                      ? t(BUILD_PHASE_I18N_KEYS[status.phase])
                      : status.phase}
                  </dd>
                </div>
              ) : null}
              {status.state === "ready" &&
              (status.vector_failed_count ?? 0) > 0 ? (
                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted">
                    {t(I18nKey.RETRIEVAL$SETTINGS_VECTOR_PENDING)}
                  </dt>
                  <dd
                    data-testid="retrieval-status-vector-pending"
                    title={status.last_vector_error ?? undefined}
                    className="text-sm text-warning break-words"
                  >
                    {t(I18nKey.RETRIEVAL$SETTINGS_VECTOR_PENDING_VALUE, {
                      count: status.vector_failed_count,
                    })}
                  </dd>
                </div>
              ) : null}
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted">
                  {t(I18nKey.RETRIEVAL$SETTINGS_CHANNELS)}
                </dt>
                <dd
                  data-testid="retrieval-status-channels"
                  className="font-mono text-sm text-content break-words"
                >
                  {channelText}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted">
                {t(I18nKey.RETRIEVAL$SETTINGS_LAST_ERROR)}
              </span>
              <span
                data-testid="retrieval-status-last-error"
                className={
                  status.last_error
                    ? "text-sm text-danger break-words"
                    : "text-sm text-muted"
                }
              >
                {status.last_error ?? "—"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="relative inline-flex">
                <BrandButton
                  testId="retrieval-ensure-button"
                  type="button"
                  variant={canEnsure ? "primary" : "secondary"}
                  isDisabled={
                    isEnsuring ||
                    isBuilding ||
                    resolveMissing ||
                    !debouncedWorkspace.trim()
                  }
                  aria-busy={isEnsuring}
                  onClick={() => ensure()}
                >
                  {isBuilding || isEnsuring
                    ? t(I18nKey.RETRIEVAL$SETTINGS_ENSURING)
                    : t(I18nKey.RETRIEVAL$SETTINGS_ENSURE)}
                </BrandButton>
                <HelpHint
                  testId="retrieval-ensure-help"
                  text={t(I18nKey.RETRIEVAL$SETTINGS_ENSURE_HELP)}
                />
              </div>
              <div className="relative inline-flex">
                <BrandButton
                  testId="retrieval-rebuild-button"
                  type="button"
                  variant="secondary"
                  isDisabled={
                    isRebuilding ||
                    isCancelling ||
                    resolveMissing ||
                    !debouncedWorkspace.trim()
                  }
                  aria-busy={isRebuilding}
                  onClick={() => {
                    rebuild();
                    refetch();
                  }}
                >
                  {t(I18nKey.RETRIEVAL$SETTINGS_REBUILD)}
                </BrandButton>
                <HelpHint
                  testId="retrieval-rebuild-help"
                  text={t(I18nKey.RETRIEVAL$SETTINGS_REBUILD_HELP)}
                />
              </div>
              <BrandButton
                testId="retrieval-cancel-button"
                type="button"
                variant="tertiary"
                isDisabled={!isBuilding || isCancelling}
                aria-busy={isCancelling}
                onClick={() => cancel()}
              >
                {t(I18nKey.RETRIEVAL$SETTINGS_CANCEL)}
              </BrandButton>
            </div>
          </div>
        ) : null}
      </section>

      <section
        className="rounded-md border border-border bg-surface-raised p-4"
        data-testid="retrieval-embedding-section"
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="retrieval-embedding-key"
              className="text-sm text-content"
            >
              {t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_LABEL)}
            </label>
            <span
              data-testid="retrieval-embedding-state"
              className={
                embeddingKeyIsSet === false
                  ? "text-xs text-warning break-words"
                  : "text-xs text-muted"
              }
            >
              {embeddingKeyIsSet === null
                ? t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_STATE_UNKNOWN)
                : embeddingKeyIsSet
                  ? t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_STATE_SET)
                  : t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_STATE_UNSET)}
            </span>
          </div>
          <input
            id="retrieval-embedding-key"
            data-testid="retrieval-embedding-input"
            type="password"
            autoComplete="off"
            value={embeddingKeyValue}
            onChange={(event) => setEmbeddingKeyValue(event.target.value)}
            placeholder={t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_PLACEHOLDER)}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-content placeholder:text-muted"
          />
          <div className="flex items-center gap-3">
            <BrandButton
              testId="retrieval-embedding-save"
              type="button"
              variant="secondary"
              isDisabled={isSavingEmbeddingKey}
              aria-busy={isSavingEmbeddingKey}
              onClick={handleSaveEmbeddingKey}
            >
              {isSavingEmbeddingKey
                ? t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_SAVING)
                : t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_SAVE)}
            </BrandButton>
            {embeddingSaveFeedback ? (
              <span
                data-testid="retrieval-embedding-feedback"
                className={
                  embeddingSaveFeedback.ok
                    ? "text-xs text-success"
                    : "text-xs text-danger"
                }
              >
                {embeddingSaveFeedback.ok
                  ? t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_SAVED)
                  : t(I18nKey.RETRIEVAL$SETTINGS_EMBEDDING_SAVE_FAILED)}
              </span>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}

export default RetrievalSettingsScreen;
