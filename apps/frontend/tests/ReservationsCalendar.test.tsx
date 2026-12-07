import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEntry, Charger, Reservation } from '../src/api/types';
import ReservationsCalendar from '../src/features/reservations/ReservationsCalendar';
import { jsonResponse } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

const CHARGERS: Charger[] = [
  { id: 'c1', code: 'EV-01', name: 'Jeden', location: 'Londyn', city: 'Londyn' },
  { id: 'c2', code: 'EV-02', name: 'Dwa', location: 'Leeds', city: 'Leeds' },
];

// A Monday noon: the week view shows Monday 2026-11-30 to Sunday 2026-12-06.
const NOW = new Date('2026-11-30T12:00:00.000Z');

const MINE: Reservation = {
  id: 'r1',
  chargerId: 'c1',
  charger: { code: 'EV-01', name: 'Jeden', location: 'Londyn' },
  start: '2026-12-08T10:00:00.000Z',
  end: '2026-12-08T12:00:00.000Z',
  hours: 2,
  planId: null,
  plan: null,
  createdAt: '2026-12-01T10:00:00.000Z',
};

const BUSY: CalendarEntry[] = [
  {
    id: 'r1',
    chargerId: 'c1',
    start: '2026-12-02T10:00:00.000Z',
    end: '2026-12-02T12:00:00.000Z',
    mine: true,
  },
  { chargerId: 'c2', start: '2026-12-03T14:00:00.000Z', end: '2026-12-03T15:00:00.000Z', mine: false },
];

function stubBackend(
  options: { busy?: CalendarEntry[]; calendarFails?: boolean; mine?: Reservation[] } = {},
) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
    if (url.includes('/api/reservations/calendar')) {
      if (options.calendarFails) throw new TypeError('offline');
      return jsonResponse({ reservations: options.busy ?? BUSY });
    }
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    const mine = options.mine ?? [{ ...MINE, start: BUSY[0]!.start, end: BUSY[0]!.end }];
    return jsonResponse({ reservations: mine, total: mine.length, limit: 50, offset: 0 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ReservationsCalendar', () => {
  it('goes to the week of the window that was booked', async () => {
    const fetchMock = stubBackend();
    const calendarFroms = (mock: typeof fetchMock) =>
      mock.mock.calls
        .map(([url]) => String(url))
        .filter((url) => url.includes('/calendar'))
        .map((url) => new URL(url).searchParams.get('from'));
    const { rerender } = renderWithProviders(<ReservationsCalendar />);
    await waitFor(() => expect(calendarFroms(fetchMock).length).toBeGreaterThan(0));

    rerender(<ReservationsCalendar jump={{ id: 1, date: '2026-12-16' }} />);

    // The week of Wednesday 16.12 starts on Monday 14.12.
    await waitFor(() => expect(calendarFroms(fetchMock).at(-1)).toBe('2026-12-14T00:00:00.000Z'));
  });

  describe('past and present', () => {
    it('draws a reservation that is over in its own colours, mine and other', async () => {
      // BUSY: mine on 02.12 10:00-12:00 and somebody else's on 03.12 14:00-15:00. Both are over.
      vi.setSystemTime(new Date('2026-12-04T12:00:00.000Z'));
      stubBackend();
      const { container } = renderWithProviders(<ReservationsCalendar />);

      await waitFor(() => expect(container.querySelectorAll('.booking--over')).toHaveLength(2));
      expect(container.querySelector('.booking--over.booking--mine')).not.toBeNull();
      expect(container.querySelector('.booking--over.booking--other')).not.toBeNull();
      expect(container.querySelector('.booking--live')).toBeNull();
    });

    it('marks the reservation in progress, which is the one that charges', async () => {
      vi.setSystemTime(new Date('2026-12-02T11:00:00.000Z'));
      stubBackend();
      const { container } = renderWithProviders(<ReservationsCalendar />);

      await waitFor(() => expect(container.querySelectorAll('.booking--live')).toHaveLength(1));
      expect(container.querySelector('.booking--live')).toHaveClass('booking--mine');
      expect(container.querySelector('.booking--upcoming.booking--other')).not.toBeNull();
    });
  });

  describe('limits of the weeks that can be shown', () => {
    const prev = (container: HTMLElement) => container.querySelector<HTMLButtonElement>('.fc-prev-button')!;
    const next = (container: HTMLElement) => container.querySelector<HTMLButtonElement>('.fc-next-button')!;
    const title = (container: HTMLElement) => container.querySelector('.fc-toolbar-title');

    it('does not go back before 30.11.26', async () => {
      stubBackend();
      const { container } = renderWithProviders(<ReservationsCalendar />);

      await waitFor(() => expect(title(container)).toHaveTextContent('30.11.26 – 06.12.26'));
      expect(prev(container)).toBeDisabled();
      expect(next(container)).toBeEnabled();
    });

    it('says that a week that is over is a record of the past', async () => {
      vi.setSystemTime(new Date('2026-12-14T12:00:00.000Z'));
      stubBackend();
      const { container } = renderWithProviders(<ReservationsCalendar />);
      await waitFor(() => expect(title(container)).toHaveTextContent('14.12.26 – 20.12.26'));
      expect(screen.queryByRole('note')).not.toBeInTheDocument();

      fireEvent.click(prev(container));

      await waitFor(() => expect(title(container)).toHaveTextContent('07.12.26 – 13.12.26'));
      expect(screen.getByRole('note')).toHaveTextContent('miniony okres');
    });

    it('does not go further than 31 days ahead', async () => {
      vi.setSystemTime(new Date('2026-12-05T12:00:00.000Z'));
      stubBackend();
      const { container } = renderWithProviders(<ReservationsCalendar />);
      await waitFor(() => expect(title(container)).toHaveTextContent('30.11.26 – 06.12.26'));

      // The last day a reservation can start on is 05.01.27, in the week of 04.01.27.
      for (const week of ['07.12.26', '14.12.26', '21.12.26', '28.12.26', '04.01.27']) {
        fireEvent.click(next(container));
        await waitFor(() => expect(title(container)).toHaveTextContent(week));
      }

      expect(next(container)).toBeDisabled();
      expect(prev(container)).toBeEnabled();
    });
  });

  it('writes the dates as dd.mm.rr in the title and over the days', async () => {
    stubBackend();
    const { container } = renderWithProviders(<ReservationsCalendar />);

    await waitFor(() =>
      expect(container.querySelector('.fc-toolbar-title')).toHaveTextContent('30.11.26 – 06.12.26'),
    );
    const headers = [...container.querySelectorAll('.fc-col-header-cell')].map((cell) => cell.textContent);
    expect(headers[0]).toBe('pon., 30.11');
    expect(headers[6]).toBe('niedz., 06.12');
  });

  it('asks for the visible week, converted from London time', async () => {
    const fetchMock = stubBackend();
    renderWithProviders(<ReservationsCalendar />);

    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes('/calendar'))).toBe(true));
    const url = new URL(fetchMock.mock.calls.find(([u]) => u.includes('/calendar'))![0]);
    expect(url.searchParams.get('from')).toBe('2026-11-30T00:00:00.000Z');
    expect(url.searchParams.get('to')).toBe('2026-12-07T00:00:00.000Z');
  });

  it('shows own and other bookings with the charger code', async () => {
    stubBackend();
    renderWithProviders(<ReservationsCalendar />);

    expect(await screen.findByText('EV-01 (moja)')).toBeInTheDocument();
    expect(await screen.findByText('EV-02 (zajęta)')).toBeInTheDocument();
  });

  it('gives own and other bookings different styles', async () => {
    stubBackend();
    renderWithProviders(<ReservationsCalendar />);

    expect((await screen.findByText('EV-01 (moja)')).closest('.fc-event')).toHaveClass('booking--mine');
    expect((await screen.findByText('EV-02 (zajęta)')).closest('.fc-event')).toHaveClass('booking--other');
  });

  it('shows details and a cancel button when an own booking is clicked', async () => {
    stubBackend();
    renderWithProviders(<ReservationsCalendar />);

    await userEvent.click(await screen.findByText('EV-01 (moja)'));

    const details = await screen.findByRole('status');
    expect(details).toHaveTextContent('EV-01');
    expect(details).toHaveTextContent('Londyn');
    expect(within(details).getByRole('button', { name: 'Anuluj rezerwację' })).toBeEnabled();
  });

  it("shows nothing for somebody else's booking", async () => {
    stubBackend();
    renderWithProviders(<ReservationsCalendar />);

    await userEvent.click(await screen.findByText('EV-02 (zajęta)'));

    expect(screen.queryByRole('button', { name: 'Anuluj rezerwację' })).not.toBeInTheDocument();
  });

  it('cancels the selected reservation', async () => {
    const fetchMock = stubBackend();
    renderWithProviders(<ReservationsCalendar />);
    await userEvent.click(await screen.findByText('EV-01 (moja)'));

    await userEvent.click(await screen.findByRole('button', { name: 'Anuluj rezerwację' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, anuluj' }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true),
    );
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')![0]).toBe(
      'http://localhost:3001/api/reservations/r1',
    );
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('requests the next week after navigating forward', async () => {
    const fetchMock = stubBackend({ busy: [] });
    renderWithProviders(<ReservationsCalendar />);
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => u.includes('/calendar'))).toBe(true));

    await userEvent.click(screen.getByRole('button', { name: /next|następn/i }));

    await waitFor(() => {
      const froms = fetchMock.mock.calls
        .filter(([u]) => u.includes('/calendar'))
        .map(([u]) => new URL(u).searchParams.get('from'));
      expect(froms).toContain('2026-12-07T00:00:00.000Z');
    });
  });

  it('offers a retry when the calendar cannot be loaded', async () => {
    stubBackend({ calendarFails: true });
    renderWithProviders(<ReservationsCalendar />);

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('button', { name: 'Spróbuj ponownie' })).toBeInTheDocument();
  });
});
