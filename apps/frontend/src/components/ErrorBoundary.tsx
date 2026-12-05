import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useI18n } from '../i18n/I18nContext';

function Crashed({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="error" role="alert">
      <p>{t('crash.text')}</p>
      <button type="button" onClick={onRetry}>
        {t('common.retry')}
      </button>
    </div>
  );
}

interface State {
  failed: boolean;
}

// Catches an error thrown while a part of the page is drawn, so that this part shows a message
// instead of the whole page going blank. Errors of requests are not caught here: those are shown
// where the request is made.
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('A part of the page failed to draw', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.failed) return <Crashed onRetry={() => this.setState({ failed: false })} />;
    return this.props.children;
  }
}
