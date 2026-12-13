import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import { copyToClipboard } from "#/utils/copy-to-clipboard";

interface ErrorIdRowProps {
  id: string;
  testId?: string;
}

/** Small "Request ID: <id>" row with a copy action for true server errors. */
export function ErrorIdRow({ id, testId = "error-id-row" }: ErrorIdRowProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    if (await copyToClipboard(id)) setCopied(true);
  };
  return (
    <div
      className="flex items-center gap-2 text-xs text-muted"
      data-testid={testId}
    >
      <span>
        {t(I18nKey.ERROR$REQUEST_ID)}:{" "}
        <code className="font-mono break-all">{id}</code>
      </span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={t(I18nKey.ERROR$REQUEST_ID)}
        data-testid={`${testId}-copy`}
        className="shrink-0 text-muted hover:text-content"
      >
        {copied ? (
          <Check className="size-3.5" aria-hidden />
        ) : (
          <Copy className="size-3.5" aria-hidden />
        )}
      </button>
    </div>
  );
}
