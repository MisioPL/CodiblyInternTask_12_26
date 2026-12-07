import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createQueryClient } from './api/queryClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installGlobalErrorHandlers } from './lib/globalErrors';
import { I18nProvider } from './i18n/I18nProvider';
import { TimeZoneProvider } from './lib/TimeZoneProvider';
import { ThemeProvider } from './theme/ThemeProvider';
import './index.css';

installGlobalErrorHandlers();

const queryClient = createQueryClient();

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <ThemeProvider>
          <TimeZoneProvider>
            <ErrorBoundary>
              <App />
            </ErrorBoundary>
          </TimeZoneProvider>
        </ThemeProvider>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
