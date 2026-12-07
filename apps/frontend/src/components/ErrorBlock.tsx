import type { ReactNode } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { getErrorMessage } from '../lib/errorMessages';

interface ErrorBlockProps {
  error: unknown;
  // Without it there is no retry button (the error is not something to repeat).
  onRetry?: () => void;
  // The retry is already running.
  retrying?: boolean;
  children?: ReactNode;
}

// What went wrong, in words, and a way to try again. One place for the wording and the markup.
export function ErrorBlock({ error, onRetry, retrying = false, children }: ErrorBlockProps) {
  const { t } = useI18n();
  return (
    <div className="error" role="alert">
      <p>{getErrorMessage(error, t)}</p>
      {children}
      {onRetry && (
        <button type="button" onClick={onRetry} disabled={retrying}>
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}
