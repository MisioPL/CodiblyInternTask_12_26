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

// In December London keeps UTC time, so the day 2026-12-05 runs from 2026-12-05T00:00Z to 2026-12-06T00:00Z.
const NOW = new Date('2026-12-05T12:00:00.000Z');

const ENTRIES: CalendarEntry[] = [
  {
    id: 'r1',
    chargerId: 'c1',
    start: '2026-12-05T09:00:00.000Z',
    end: '2026-12-05T11:00:00.000Z',
    mine: true,
  },
  { chargerId: 'c3', start: '2026-12-05T13:00:00.000Z', end: '2026-12-05T14:00:00.000Z', mine: false },
  { chargerId: 'c2', start: '2026-12-07T09:00:00.000Z', end: '2026-12-07T10:00:00.000Z', mine: false },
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
  fetchMock.mock.calls
    .map(([url]) => new URL(url as string))
    .filter((url) => url.pathname.endsWith('/calendar'));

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
    expect(url!.searchParams.get('from')).toBe('2026-12-05T00:00:00.000Z');
    expect(url!.searchParams.get('to')).toBe('2026-12-06T00:00:00.000Z');
  });

  it('centres on the window that was booked, again with every new click', async () => {
    const fetchMock = stub();
    const { rerender } = renderWithProviders(
      <ReservationsGantt jump={{ id: 1, date: '2026-12-10', center: '2026-12-10T10:00:00.000Z' }} />,
    );
    await screen.findByText('LON-01');

    // 24 hours around the middle of the window: 12 before 10:00 and 12 after it.
    expect(calendarUrls(fetchMock).at(-1)!.searchParams.get('from')).toBe('2026-12-09T22:00:00.000Z');
    expect(calendarUrls(fetchMock).at(-1)!.searchParams.get('to')).toBe('2026-12-10T22:00:00.000Z');

    await userEvent.click(screen.getByRole('button', { name: 'Następny dzień' }));
    await waitFor(() =>
      expect(calendarUrls(fetchMock).at(-1)!.searchParams.get('from')).toBe('2026-12-10T22:00:00.000Z'),
    );

    // The day of 10.12 is in the cache already, so what shows that it was shown again is the date.
    rerender(<ReservationsGantt jump={{ id: 2, date: '2026-12-10', center: '2026-12-10T10:00:00.000Z' }} />);
    await waitFor(() => expect(screen.getByLabelText('Dzień')).toHaveValue('10.12.26'));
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

    // 09:00-11:00: starts at 9/24 of the day and lasts 2/24 of it.
    expect(bar).toHaveStyle({ left: `${(9 / 24) * 100}%`, width: `${(2 / 24) * 100}%` });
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
      expect(calendarUrls(fetchMock).at(-1)!.searchParams.get('from')).toBe('2026-12-06T00:00:00.000Z'),
    );
    expect(screen.getByLabelText('Dzień')).toHaveValue('06.12.26');

    await userEvent.click(screen.getByRole('button', { name: 'Poprzedni dzień' }));
    await userEvent.click(screen.getByRole('button', { name: 'Poprzedni dzień' }));
    expect(screen.getByLabelText('Dzień')).toHaveValue('04.12.26');

    await userEvent.click(screen.getByRole('button', { name: 'Dziś' }));
    expect(screen.getByLabelText('Dzień')).toHaveValue('05.12.26');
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
    stub(() =>
      ++calls === 1
        ? jsonResponse({ code: 'INTERNAL_ERROR', message: 'x' }, 500)
        : jsonResponse({ reservations: ENTRIES }),
    );
    renderWithProviders(<ReservationsGantt />);

    await userEvent.click(await screen.findByRole('button', { name: 'Spróbuj ponownie' }));

    expect(await screen.findByText('LON-01')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('follows the time zone: the day starts at midnight of that zone', async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      timeZone: 'Asia/Tokyo',
    } as Intl.ResolvedDateTimeFormatOptions);
    localStorage.setItem('ev-charging-time-zone', 'browser');
    const fetchMock = stub();
    renderWithProviders(<ReservationsGantt />, { timeZoneProvider: true });
    await screen.findByRole('img', { name: /LON-01/ });

    // Midnight in Tokyo (UTC+9) is 15:00 the day before in UTC.
    const [url] = calendarUrls(fetchMock);
    expect(url!.searchParams.get('from')).toBe('2026-12-04T15:00:00.000Z');
    expect(url!.searchParams.get('to')).toBe('2026-12-05T15:00:00.000Z');
    localStorage.clear();
  });

  describe('what has happened and what is happening', () => {
    it('draws a reservation that is over in its own colours, mine and other', async () => {
      vi.setSystemTime(new Date('2026-12-05T15:00:00.000Z'));
      stub();
      renderWithProviders(<ReservationsGantt />);

      const mine = await screen.findByRole('img', { name: /LON-01: moja rezerwacja/ });
      const other = screen.getByRole('img', { name: /MAN-01: zajęta/ });

      expect(mine).toHaveClass('gantt__bar--over', 'gantt__bar--mine');
      expect(other).toHaveClass('gantt__bar--over');
      expect(other).not.toHaveClass('gantt__bar--mine');
    });

    it('marks the reservation in progress, which charges', async () => {
      vi.setSystemTime(new Date('2026-12-05T10:00:00.000Z'));
      stub();
      renderWithProviders(<ReservationsGantt />);

      const mine = await screen.findByRole('img', { name: /LON-01: moja rezerwacja/ });

      expect(mine).toHaveClass('gantt__bar--live');
      expect(screen.getByRole('img', { name: /MAN-01: zajęta/ })).toHaveClass('gantt__bar--upcoming');
    });
  });

  describe('limits of the days that can be shown', () => {
    it('starts on 05.12.26, today, with no note about the past', async () => {
      stub();
      renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');

      expect(screen.queryByRole('note')).not.toBeInTheDocument();
    });

    it('says that a day that is over is a record of the past', async () => {
      stub();
      renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');

      await userEvent.click(screen.getByRole('button', { name: 'Poprzedni dzień' }));

      expect(await screen.findByRole('note')).toHaveTextContent('Ten dzień już minął');
    });

    it('does not go back before 30.11.26', async () => {
      stub(() => jsonResponse({ reservations: [] }));
      renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');
      const back = screen.getByRole('button', { name: 'Poprzedni dzień' });

      for (let day = 0; day < 5; day++) await userEvent.click(back);

      expect(screen.getByLabelText('Dzień')).toHaveValue('30.11.26');
      expect(back).toBeDisabled();
    });

    it('does not go further than 31 days ahead', async () => {
      stub(() => jsonResponse({ reservations: [] }));
      renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');
      const forward = screen.getByRole('button', { name: 'Następny dzień' });

      // 05.12.26 plus 31 days is 05.01.27.
      await userEvent.clear(screen.getByLabelText('Dzień'));
      await userEvent.type(screen.getByLabelText('Dzień'), '040127');
      expect(forward).toBeEnabled();
      await userEvent.click(forward);

      expect(screen.getByLabelText('Dzień')).toHaveValue('05.01.27');
      expect(forward).toBeDisabled();
    });

    it('does not accept a typed date outside the limits, and says so', async () => {
      const fetchMock = stub(() => jsonResponse({ reservations: [] }));
      renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');
      const before = calendarUrls(fetchMock).length;

      await userEvent.clear(screen.getByLabelText('Dzień'));
      await userEvent.type(screen.getByLabelText('Dzień'), '150227');

      expect(screen.getByText('Data poza zakresem: od 30.11.26 do 05.01.27.')).toBeVisible();
      expect(calendarUrls(fetchMock)).toHaveLength(before);
    });

    it('shows the day that was valid again once the field is left', async () => {
      stub(() => jsonResponse({ reservations: [] }));
      renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');

      await userEvent.clear(screen.getByLabelText('Dzień'));
      await userEvent.type(screen.getByLabelText('Dzień'), '150227');
      await userEvent.click(screen.getByRole('button', { name: 'Dziś' }));

      expect(screen.getByLabelText('Dzień')).toHaveValue('05.12.26');
    });
  });

  describe('the time now on the axis', () => {
    it('names the current time above the line, in the zone in use', async () => {
      stub();
      const { container } = renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');

      expect(container.querySelector('.gantt__now-label')).toHaveTextContent('12:00');
      expect(container.querySelector('.gantt__now--axis')).not.toBeNull();
    });

    it('leaves out the hour label that would lie under it', async () => {
      stub();
      const { container } = renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');

      const hidden = [...container.querySelectorAll('.gantt__tick--hidden')].map((tick) => tick.textContent);
      expect(hidden).toEqual(['12:00']);
    });

    it('is not there on a day that is not today', async () => {
      stub();
      const { container } = renderWithProviders(<ReservationsGantt />);
      await screen.findByText('LON-01');

      await userEvent.click(screen.getByRole('button', { name: 'Następny dzień' }));

      expect(container.querySelector('.gantt__now-label')).toBeNull();
      expect(container.querySelector('.gantt__tick--hidden')).toBeNull();
    });
  });
});
