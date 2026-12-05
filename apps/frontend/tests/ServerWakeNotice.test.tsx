import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Skeleton } from '../src/components/Skeleton';
import { ServerWakeNotice, WAKE_NOTICE_DELAY_MS } from '../src/components/ServerWakeNotice';
import { LANGUAGE_STORAGE_KEY } from '../src/i18n/I18nContext';
import { renderWithProviders } from './renderWithProviders';

const NOTICE = /Budzę serwer/;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('ServerWakeNotice', () => {
  it('stays quiet while the server answers quickly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ days: [], cleanestDate: null }), { status: 200 })),
    );
    renderWithProviders(<ServerWakeNotice />);

    await advance(WAKE_NOTICE_DELAY_MS + 1000);

    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('explains the wait when the first request is slow', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    renderWithProviders(<ServerWakeNotice />);

    await advance(WAKE_NOTICE_DELAY_MS - 100);
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();

    await advance(200);
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
  });

  it('goes away when the server finally answers', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockReturnValue(new Promise<Response>((resolve) => (answer = resolve))),
    );
    renderWithProviders(<ServerWakeNotice />);
    await advance(WAKE_NOTICE_DELAY_MS + 100);
    expect(screen.getByText(NOTICE)).toBeInTheDocument();

    await act(async () => {
      answer(new Response(JSON.stringify({ days: [], cleanestDate: null }), { status: 200 }));
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('does not appear when the first request fails fast', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    renderWithProviders(<ServerWakeNotice />);

    await advance(WAKE_NOTICE_DELAY_MS + 1000);

    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('speaks English when the page does', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    renderWithProviders(<ServerWakeNotice />, { i18nProvider: true });

    await advance(WAKE_NOTICE_DELAY_MS + 100);

    expect(screen.getByText(/Waking the server up/)).toBeInTheDocument();
  });
});

describe('Skeleton', () => {
  it('is a busy status that names what is loading', () => {
    renderWithProviders(<Skeleton label="Ładowanie danych…" height={120} />);

    const status = screen.getByRole('status');

    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('Ładowanie danych…');
    expect(status).toHaveStyle({ height: '120px' });
  });
});
