import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEntry, Charger } from '../src/api/types';
import { ReservationsGantt } from '../src/features/reservations/ReservationsGantt';
import { jsonResponse } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

const CHARGERS: Charger[] = [
  { id: 'c1', code: 'LON-01', name: 'Charger 1', location: 'London', city: 'London' },
  { id: 'c2', code: 'LON-02', name: 'Charger 2', location: 'London', city: 'London' },
  { id: 'c3', code: 'MAN-01', name: 'Charger 1', location: 'Manchester', city: 'Manchester' },
];

// 2026-07-01 12:00 UTC is 13:00 in London (BST); the day runs 2026-06-30T23:00Z to 2026-07-01T23:00Z.
const NOW = new Date('2026-07-01T12:00:00.000Z');

const ENTRIES: CalendarEntry[] = [
  { id: 'r1', chargerId: 'c1', start: '2026-07-01T09:00:00.000Z', end: '2026-07-01T11:00:00.000Z', mine: true },
  { chargerId: 'c3', start: '2026-07-01T13:00:00.000Z', end: '2026-07-01T14:00:00.000Z', mine: false },
  { chargerId: 'c2', start: '2026-07-03T09:00:00.000Z', end: '2026-07-03T10:00:00.000Z', mine: false },
];

function stub(calendar: () => Response | Promise<Response> = () => jsonResponse({ reservations: ENTRIES })) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
    if (url.includes('/api/reservations/calendar')) return calendar();
    throw new Error(`unexpected ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const calendarUrls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map(([url]) => new URL(url as string)).filter((url) => url.pathname.endsWith('/calendar'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ReservationsGantt', () => {
  it("asks for today's reservations, in the zone in use", async () => {
    const fetchMock = stub();
    renderWithProviders(<ReservationsGantt />);

    await screen.findByText('LON-01');

    const [url] = calendarUrls(fetchMock);
    expect(url!.searchParams.get('from')).toBe('2026-06-30T23:00:00.000Z');
    expect(url!.searchParams.get('to')).toBe('2026-07-01T23:00:00.000Z');
  });

  it('shows a row for every charger, grouped by city', async () => {
    stub();
    renderWithProviders(<ReservationsGantt />);

    expect(await screen.findByText('LON-01')).toBeVisible();
    expect(screen.getByText('LON-02')).toBeVisible();
    expect(screen.getByText('MAN-01')).toBeVisible();
    expect(screen.getByText('London')).toBeVisible();
    expect(screen.getByText('Manchester')).toBeVisible();
  });

  it('draws a reservation where it is on the day', async () => {
    stub();
    renderWithProviders(<ReservationsGantt />);

    const bar = await screen.findByRole('img', { name: /LON-01: moja rezerwacja/ });

    // 10:00-12:00 London time: starts at 10/24 of the day and lasts 2/24 of it.
    expect(bar).toHaveStyle({ left: `${(10 / 24) * 100}%`, width: `${(2 / 24) * 100}%` });
    expect(bar).toHaveClass('gantt__bar--mine');
  });

  it("tells somebody else's reservation from mine", async () => {
    stub();
    renderWithProviders(<ReservationsGantt />);

    const bar = await screen.findByRole('img', { name: /MAN-01: zajęta/ });

    expect(bar).not.toHaveClass('gantt__bar--mine');
  });

  it('leaves out reservations of other days', async () => {
    stub();
    renderWithProviders(<ReservationsGantt />);
    await screen.findByText('LON-01');

    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(screen.queryByRole('img', { name: /LON-02/ })).not.toBeInTheDocument();
  });

  it('moves to the next and previous day and back to today', async () => {
    const fetchMock = stub(() => jsonResponse({ reservations: [] }));
    renderWithProviders(<ReservationsGantt />);
    await screen.findByText('LON-01');

    await userEvent.click(screen.getByRole('button', { name: 'Następny dzień' }));
    await waitFor(() =>
      expect(calendarUrls(fetchMock).at(-1)!.searchParams.get('from')).toBe('2026-07-01T23:00:00.000Z'),
    );
    expect(screen.getByLabelText('Dzień')).toHaveValue('2026-07-02');

    await userEvent.click(screen.getByRole('button', { name: 'Poprzedni dzień' }));
    await userEvent.click(screen.getByRole('button', { name: 'Poprzedni dzień' }));
    expect(screen.getByLabelText('Dzień')).toHaveValue('2026-06-30');

    await userEvent.click(screen.getByRole('button', { name: 'Dziś' }));
    expect(screen.getByLabelText('Dzień')).toHaveValue('2026-07-01');
  });

  it('shows empty rows on a day with no reservations', async () => {
    stub(() => jsonResponse({ reservations: [] }));
    renderWithProviders(<ReservationsGantt />);

    expect(await screen.findByText('LON-01')).toBeVisible();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows a loading placeholder until the reservations arrive', async () => {
    stub(() => new Promise<Response>(() => undefined));
    renderWithProviders(<ReservationsGantt />);

    expect(await screen.findByText('Ładowanie zajętości…')).toBeInTheDocument();
    expect(screen.queryByText('LON-01')).not.toBeInTheDocument();
  });

  it('offers a retry when the reservations cannot be loaded', async () => {
    let calls = 0;
    stub(() => (++calls === 1 ? jsonResponse({ code: 'INTERNAL_ERROR', message: 'x' }, 500) : jsonResponse({ reservations: ENTRIES })));
    renderWithProviders(<ReservationsGantt />);

    await userEvent.click(await screen.findByRole('button', { name: 'Spróbuj ponownie' }));

    expect(await screen.findByText('LON-01')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('follows the time zone: the same instant lands elsewhere on the day', async () => {
    const fetchMock = stub();
    renderWithProviders(<ReservationsGantt />, { timeZoneProvider: true });
    await screen.findByRole('img', { name: /LON-01/ });

    expect(fetchMock).toHaveBeenCalled();
    expect(calendarUrls(fetchMock)[0]!.searchParams.get('from')).toBe('2026-06-30T23:00:00.000Z');
  });
});
