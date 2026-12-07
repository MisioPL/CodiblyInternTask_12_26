import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../src/i18n/I18nProvider';
import { useChargerCode } from '../src/lib/useChargerCode';
import { jsonResponse } from './fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <I18nProvider>{children}</I18nProvider>
    </QueryClientProvider>
  );
}

const stubChargers = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      jsonResponse({
        chargers: [{ id: 'c1', code: 'EV-01', name: 'Jeden', location: 'Londyn', city: 'Londyn' }],
      }),
    ),
  );

describe('useChargerCode', () => {
  it('gives the code of a charger once the chargers are loaded', async () => {
    stubChargers();
    const { result } = renderHook(() => useChargerCode(), { wrapper });

    await waitFor(() => {
      expect(result.current('c1')).toBe('EV-01');
    });
  });

  it('gives the word for a charger in the language in use for an id it does not know', async () => {
    stubChargers();
    const { result } = renderHook(() => useChargerCode(), { wrapper });
    await waitFor(() => {
      expect(result.current('c1')).toBe('EV-01');
    });

    expect(result.current('nope')).toBe('ładowarka');
  });
});
