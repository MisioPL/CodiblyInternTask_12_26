import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { TimeZoneProvider } from '../src/lib/TimeZoneProvider';

interface Options {
  // Mount the time zone provider, so the zone can be switched. Off: everything shows UK time.
  timeZoneProvider?: boolean;
}

export function renderWithProviders(ui: ReactElement, { timeZoneProvider = false }: Options = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const content = timeZoneProvider ? <TimeZoneProvider>{ui}</TimeZoneProvider> : ui;
  return render(<QueryClientProvider client={queryClient}>{content}</QueryClientProvider>);
}
