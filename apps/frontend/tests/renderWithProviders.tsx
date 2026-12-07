import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nProvider } from '../src/i18n/I18nProvider';
import { TimeZoneProvider } from '../src/lib/TimeZoneProvider';
import { ThemeProvider } from '../src/theme/ThemeProvider';

interface Options {
  // Mount the time zone provider, so the zone can be switched. Off: everything shows UK time.
  timeZoneProvider?: boolean;
  // Mount the language provider. Off: the page is Polish.
  i18nProvider?: boolean;
  // Mount the theme provider.
  themeProvider?: boolean;
}

export function renderWithProviders(
  ui: ReactElement,
  { timeZoneProvider = false, i18nProvider = false, themeProvider = false }: Options = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (element: ReactElement) => {
    let content = element;
    if (timeZoneProvider) content = <TimeZoneProvider>{content}</TimeZoneProvider>;
    if (themeProvider) content = <ThemeProvider>{content}</ThemeProvider>;
    if (i18nProvider) content = <I18nProvider>{content}</I18nProvider>;
    return <QueryClientProvider client={queryClient}>{content}</QueryClientProvider>;
  };
  const result = render(wrap(ui));
  // A rerender keeps the same providers, and so the same query cache.
  return { ...result, rerender: (next: ReactElement) => result.rerender(wrap(next)) };
}
