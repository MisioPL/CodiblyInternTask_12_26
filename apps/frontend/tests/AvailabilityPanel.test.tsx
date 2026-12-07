import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AvailableWindowResult } from '../src/api/types';
import { ChargingWindowSection } from '../src/features/charging-window/ChargingWindowSection';
import { jsonResponse, makeAvailability, makePlan, makeWindowResult, withAvailability } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => {
  vi.unstubAllGlobals();
});

const IDEAL = { start: '2026-12-05T03:30:00.000Z', end: '2026-12-05T06:30:00.000Z', cleanShare: 66 };

// The ideal window is taken everywhere; the best free one is a little less clean.
const taken = (overrides: Partial<AvailableWindowResult> = {}) =>
  makeAvailability({
    ideal: { ...IDEAL, available: false, chargerIds: [] },
    bestAvailable: {
      start: '2026-12-05T10:00:00.000Z',
      end: '2026-12-05T13:00:00.000Z',
      cleanShare: 62.5,
      chargerIds: ['c2'],
    },
    ...overrides,
  });

async function search(availability: AvailableWindowResult, onBook = vi.fn()) {
  const windowFetch = vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()));
  vi.stubGlobal('fetch', withAvailability(windowFetch, availability));
  renderWithProviders(<ChargingWindowSection onBook={onBook} />);
  await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));
  await screen.findByRole('heading', { name: 'Dostępność ładowarek' });
  return onBook;
}

describe('AvailabilityPanel: ideal window is free', () => {
  it('says which chargers are free for it', async () => {
    await search(makeAvailability());

    expect(await screen.findByText(/jest wolne na:/)).toHaveTextContent('EV-01, EV-02');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('offers a booking button for every free charger and passes the charger on', async () => {
    const onBook = await search(makeAvailability());

    await userEvent.click(await screen.findByRole('button', { name: 'Zarezerwuj EV-02' }));

    expect(screen.getByRole('button', { name: 'Zarezerwuj EV-01' })).toBeVisible();
    expect(onBook).toHaveBeenCalledExactlyOnceWith({ start: IDEAL.start, hours: 3, chargerId: 'c2' });
  });

  it('lists only the chargers that are free', async () => {
    await search(makeAvailability({ ideal: { ...IDEAL, available: true, chargerIds: ['c1'] } }));

    expect(await screen.findByRole('button', { name: 'Zarezerwuj EV-01' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Zarezerwuj EV-02' })).not.toBeInTheDocument();
  });
});

describe('AvailabilityPanel: ideal window is taken', () => {
  it('warns that every charger is taken', async () => {
    await search(taken());

    expect(await screen.findByRole('note')).toHaveTextContent('jest zajęte na wszystkich ładowarkach');
  });

  it('offers the best free window with how much less clean it is', async () => {
    await search(taken());

    const text = await screen.findByText(/Najlepsze dostępne okno:/);
    expect(text.closest('p')).toHaveTextContent('62,5%');
    expect(text.closest('p')).toHaveTextContent('o 3,5 p.p. mniej niż idealne');
  });

  it('books the best free window on its charger', async () => {
    const onBook = await search(taken());

    await userEvent.click(await screen.findByRole('button', { name: 'Zarezerwuj EV-02' }));

    expect(onBook).toHaveBeenCalledExactlyOnceWith({
      start: '2026-12-05T10:00:00.000Z',
      hours: 3,
      chargerId: 'c2',
    });
  });

  it('offers the longest free part of the ideal window, booked for its own length', async () => {
    const onBook = await search(
      taken({
        idealShorter: {
          start: '2026-12-05T04:30:00.000Z',
          end: '2026-12-05T06:30:00.000Z',
          cleanShare: 68,
          hours: 2,
          chargerIds: ['c1'],
        },
      }),
    );

    const text = await screen.findByText(/krótszy, wolny fragment idealnego okna/);
    expect(text.closest('p')).toHaveTextContent('2 h');
    expect(text.closest('p')).toHaveTextContent('68,0%');
    const option = text.closest('.availability__option') as HTMLElement;
    await userEvent.click(within(option).getByRole('button', { name: 'Zarezerwuj EV-01' }));

    expect(onBook).toHaveBeenCalledExactlyOnceWith({
      start: '2026-12-05T04:30:00.000Z',
      hours: 2,
      chargerId: 'c1',
    });
  });

  it('says so when no charger is free for the whole time, but still offers a free part', async () => {
    await search(
      taken({
        bestAvailable: null,
        idealShorter: {
          start: '2026-12-05T05:30:00.000Z',
          end: '2026-12-05T06:30:00.000Z',
          cleanShare: 70,
          hours: 1,
          chargerIds: ['c2'],
        },
      }),
    );

    expect(await screen.findByText(/Żadna ładowarka nie jest wolna przez pełny czas/)).toBeVisible();
    expect(screen.queryByText(/Najlepsze dostępne okno:/)).not.toBeInTheDocument();
    expect(screen.getByText(/krótszy, wolny fragment/)).toBeVisible();
  });

  it('offers nothing to book when there is no free window and no free part', async () => {
    await search(taken({ bestAvailable: null, idealShorter: null }));

    expect(await screen.findByText(/Żadna ładowarka nie jest wolna przez pełny czas/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Zarezerwuj EV/ })).not.toBeInTheDocument();
  });
});

describe('AvailabilityPanel: without a booking handler', () => {
  it('shows the answer but no booking buttons', async () => {
    vi.stubGlobal('fetch', withAvailability(vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()))));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));

    expect(await screen.findByText(/jest wolne na:/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Zarezerwuj/ })).not.toBeInTheDocument();
  });
});

describe('AvailabilityPanel: requests, loading and errors', () => {
  it('asks for the same hours and sources as the window search', async () => {
    const windowFetch = vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()));
    const base = withAvailability(windowFetch);
    const availabilityUrls: string[] = [];
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (url.includes('/available')) availabilityUrls.push(url);
      return base(url, init);
    });
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Woda' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Atom' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Biomasa' }));
    await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));

    await screen.findByText(/jest wolne na:/);
    expect(availabilityUrls).toEqual([
      'http://localhost:3001/api/charging-window/available?hours=3&sources=wind%2Csolar',
    ]);
    expect(windowFetch.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:3001/api/charging-window?hours=3&sources=wind%2Csolar',
    ]);
  });

  it('shows a loading message while the availability is checked', async () => {
    vi.stubGlobal('fetch', (url: string) => {
      if (url.includes('/available')) return new Promise<Response>(() => undefined);
      if (url.endsWith('/api/chargers')) return Promise.resolve(jsonResponse({ chargers: [] }));
      if (url.includes('/api/charging-plan')) return Promise.resolve(jsonResponse(makePlan()));
      return Promise.resolve(jsonResponse(makeWindowResult()));
    });
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));

    expect(await screen.findByText('Sprawdzam dostępność ładowarek…')).toBeVisible();
    expect(screen.getByText('66,0%', { selector: '.window-result__value' })).toBeVisible();
  });

  it('keeps the window result and offers a retry when the availability fails', async () => {
    let availabilityCalls = 0;
    vi.stubGlobal('fetch', (url: string) => {
      if (url.includes('/available')) {
        availabilityCalls += 1;
        return Promise.resolve(
          availabilityCalls === 1
            ? jsonResponse({ code: 'INTERNAL_ERROR', message: 'x' }, 500)
            : jsonResponse(makeAvailability()),
        );
      }
      if (url.endsWith('/api/chargers')) return Promise.resolve(jsonResponse({ chargers: [] }));
      if (url.includes('/api/charging-plan')) return Promise.resolve(jsonResponse(makePlan()));
      return Promise.resolve(jsonResponse(makeWindowResult()));
    });
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));

    const alert = await screen.findByRole('alert');
    expect(screen.getByText('66,0%', { selector: '.window-result__value' })).toBeVisible();
    await userEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }));

    expect(await screen.findByText(/jest wolne na:/)).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('shows the error for NOT_ENOUGH_DATA from the availability endpoint', async () => {
    vi.stubGlobal('fetch', (url: string) => {
      if (url.includes('/available')) {
        return Promise.resolve(jsonResponse({ code: 'NOT_ENOUGH_DATA', message: 'x' }, 422));
      }
      if (url.endsWith('/api/chargers')) return Promise.resolve(jsonResponse({ chargers: [] }));
      if (url.includes('/api/charging-plan')) return Promise.resolve(jsonResponse(makePlan()));
      return Promise.resolve(jsonResponse(makeWindowResult()));
    });
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Brak wystarczających danych');
  });

  it('does not call the availability endpoint before a search', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(<ChargingWindowSection />);

    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('available'), expect.anything());
    expect(screen.queryByRole('heading', { name: 'Dostępność ładowarek' })).not.toBeInTheDocument();
  });
});
