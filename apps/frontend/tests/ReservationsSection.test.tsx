import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEntry, Charger, Reservation, Suggestion } from '../src/api/types';
import { ReservationsSection } from '../src/features/reservations/ReservationsSection';
import { jsonResponse, makeInterval } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

const CHARGERS: Charger[] = [
  { id: 'c1', code: 'EV-01', name: 'Jeden', location: 'Londyn', city: 'Londyn' },
  { id: 'c2', code: 'EV-02', name: 'Dwa', location: 'Leeds', city: 'Leeds' },
];

// "Now" is 2026-07-01 12:00 UTC, so the form defaults to 2026-07-02 10:00 London = 09:00 UTC.
const NOW = new Date('2026-07-01T12:00:00.000Z');
const DEFAULT_START = '2026-07-02T09:00:00.000Z';

const reservation = (overrides: Partial<Reservation> = {}): Reservation => ({
  id: 'r1',
  chargerId: 'c1',
  charger: { code: 'EV-01', name: 'Jeden', location: 'Londyn' },
  start: '2026-07-03T09:00:00.000Z',
  end: '2026-07-03T11:00:00.000Z',
  hours: 2,
  planId: null,
  plan: null,
  createdAt: '2026-07-01T10:00:00.000Z',
  ...overrides,
});

interface Backend {
  mine: Reservation[];
  busy: CalendarEntry[];
  createResponse: () => Response;
  deleteResponse: () => Response;
  // The last moment the forecast covers; null means no forecast data, 'fail' a failing request.
  forecastEnd: string | null | 'fail';
}

function stubBackend(overrides: Partial<Backend> = {}) {
  const backend: Backend = {
    mine: [],
    busy: [],
    createResponse: () =>
      jsonResponse(reservation({ start: DEFAULT_START, end: '2026-07-02T11:00:00.000Z' }), 201),
    deleteResponse: () => new Response(null, { status: 204 }),
    forecastEnd: null,
    ...overrides,
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url.endsWith('/api/energy/intervals')) {
      if (backend.forecastEnd === 'fail') return jsonResponse({ code: 'UPSTREAM_ERROR', message: 'x' }, 502);
      const intervals = backend.forecastEnd
        ? [makeInterval(new Date(Date.parse(backend.forecastEnd) - 30 * 60_000).toISOString(), '2026-07-02')]
        : [];
      return jsonResponse({ dates: [], intervals });
    }
    if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
    if (url.includes('/api/reservations/calendar')) return jsonResponse({ reservations: backend.busy });
    if (method === 'POST') return backend.createResponse();
    if (method === 'DELETE') return backend.deleteResponse();
    return jsonResponse({ reservations: backend.mine, total: backend.mine.length, limit: 50, offset: 0 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { backend, fetchMock };
}

const callsTo = (fetchMock: ReturnType<typeof vi.fn>, method: string) =>
  fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method);

const submit = () => screen.getByRole('button', { name: 'Zarezerwuj' });
const CITY_OF: Record<string, string> = { 'EV-01': 'Londyn', 'EV-02': 'Leeds' };

// The chargers of one city are shown at a time, so the city of the charger is chosen first.
async function charger(code: string) {
  const select = (await screen.findByLabelText('Miasto')) as HTMLSelectElement;
  await screen.findByRole('option', { name: CITY_OF[code] });
  if (select.value !== CITY_OF[code]) await userEvent.selectOptions(select, CITY_OF[code]!);
  return screen.findByRole('radio', { name: new RegExp(code) });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ReservationsSection: form', () => {
  it('starts with tomorrow 10:00, 2 h and nothing selected', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);

    expect(screen.getByLabelText('Data')).toHaveValue('02.07.26');
    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveValue('600');
    expect(screen.getByLabelText('Czas ładowania')).toHaveValue('2');
    await charger('EV-01');
    expect(submit()).toBeDisabled();
  });

  it('books the chosen charger with the start converted from London time', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-02'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    // The confirmation takes the focus, so the keyboard user is not left on a button that is gone from view.
    expect(await screen.findByText(/Zarezerwowano EV-01/)).toHaveFocus();
    const [url, init] = callsTo(fetchMock, 'POST')[0]!;
    expect(url).toBe('http://localhost:3001/api/reservations');
    expect(JSON.parse(init!.body as string)).toEqual({ chargerId: 'c2', start: DEFAULT_START, hours: 2 });
  });

  it('offers a start every 30 minutes', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);

    const options = within(screen.getByLabelText('Godzina rozpoczęcia')).getAllByRole('option');

    expect(options).toHaveLength(48);
    expect(options[0]).toHaveTextContent('00:00');
    expect(options[1]).toHaveTextContent('00:30');
    expect(options.at(-1)).toHaveTextContent('23:30');
    await charger('EV-01');
  });

  it('books from the half hour', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.selectOptions(screen.getByLabelText('Godzina rozpoczęcia'), '630');
    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    await waitFor(() => expect(callsTo(fetchMock, 'POST')).toHaveLength(1));
    expect(JSON.parse(callsTo(fetchMock, 'POST')[0]![1]!.body as string)).toEqual({
      chargerId: 'c1',
      start: '2026-07-02T09:30:00.000Z',
      hours: 2,
    });
  });

  it('refuses a half hour that is already over', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.clear(screen.getByLabelText('Data'));
    await userEvent.type(screen.getByLabelText('Data'), '010726');
    await userEvent.selectOptions(screen.getByLabelText('Godzina rozpoczęcia'), '750');
    await userEvent.click(await charger('EV-01'));

    expect(screen.getByRole('alert')).toHaveTextContent('musi zaczynać się w przyszłości');
    expect(callsTo(fetchMock, 'POST')).toHaveLength(0);
  });

  it('sends the chosen hour and duration', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.selectOptions(screen.getByLabelText('Godzina rozpoczęcia'), '1020');
    await userEvent.selectOptions(screen.getByLabelText('Czas ładowania'), '5');
    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    await waitFor(() => expect(callsTo(fetchMock, 'POST')).toHaveLength(1));
    expect(JSON.parse(callsTo(fetchMock, 'POST')[0]![1]!.body as string)).toEqual({
      chargerId: 'c1',
      start: '2026-07-02T16:00:00.000Z',
      hours: 5,
    });
  });

  it('marks chargers that are taken in the chosen slot but lets them be chosen to see the overlap', async () => {
    stubBackend({
      busy: [{ chargerId: 'c1', start: DEFAULT_START, end: '2026-07-02T11:00:00.000Z', mine: false }],
    });
    renderWithProviders(<ReservationsSection />);

    const taken = await charger('EV-01');
    await waitFor(() => expect(taken).toHaveAccessibleName(/zajęta w tym terminie/));
    expect(taken).toBeEnabled();
  });

  it('blocks the button and shows the overlap in red when the chosen charger is taken', async () => {
    const { fetchMock } = stubBackend({
      busy: [
        { chargerId: 'c1', start: '2026-07-02T09:30:00.000Z', end: '2026-07-02T10:30:00.000Z', mine: false },
      ],
    });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));

    expect(
      await screen.findByRole('img', { name: /EV-01: nakłada się na istniejącą rezerwację/ }),
    ).toBeVisible();
    expect(screen.getByRole('img', { name: /EV-01: podgląd Twojej rezerwacji/ })).toBeVisible();
    expect(submit()).toBeDisabled();
    expect(callsTo(fetchMock, 'POST')).toHaveLength(0);
  });

  it('draws the new reservation without any red on a free charger', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));

    expect(await screen.findByRole('img', { name: /EV-01: podgląd Twojej rezerwacji/ })).toBeVisible();
    expect(screen.queryByRole('img', { name: /nakłada się/ })).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('draws the preview on the chosen charger only, and moves it with the choice', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));
    expect(await screen.findAllByRole('img', { name: /podgląd Twojej rezerwacji/ })).toHaveLength(1);

    await userEvent.click(await charger('EV-02'));
    expect(await screen.findByRole('img', { name: /EV-02: podgląd/ })).toBeVisible();
    expect(screen.queryByRole('img', { name: /EV-01: podgląd/ })).not.toBeInTheDocument();
  });

  it('refuses a start in the past without calling the server', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.clear(screen.getByLabelText('Data'));
    await userEvent.type(screen.getByLabelText('Data'), '010726');
    await userEvent.selectOptions(screen.getByLabelText('Godzina rozpoczęcia'), '300');
    await userEvent.click(await charger('EV-01'));

    expect(screen.getByRole('alert')).toHaveTextContent('musi zaczynać się w przyszłości');
    expect(submit()).toBeDisabled();
    expect(callsTo(fetchMock, 'POST')).toHaveLength(0);
  });

  it('limits the calendar to 31 days ahead', async () => {
    stubBackend();
    const { container } = renderWithProviders(<ReservationsSection />);

    const picker = container.querySelector('.reservation-fields input[type="date"]');
    expect(picker).toHaveAttribute('min', '2026-07-01');
    expect(picker).toHaveAttribute('max', '2026-08-01');
    await charger('EV-01');
  });

  it('points out a typed date that is outside the allowed range', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);
    await charger('EV-01');

    await userEvent.clear(screen.getByLabelText('Data'));
    await userEvent.type(screen.getByLabelText('Data'), '020826');

    expect(screen.getByText('Data poza zakresem: od 01.07.26 do 01.08.26.')).toBeVisible();
    expect(screen.getByLabelText('Data')).toHaveAttribute('aria-invalid', 'true');
  });

  it('refuses a start more than 31 days ahead without calling the server', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.clear(screen.getByLabelText('Data'));
    await userEvent.type(screen.getByLabelText('Data'), '020826');
    await userEvent.click(await charger('EV-01'));

    expect(screen.getByRole('alert')).toHaveTextContent('najwyżej 31 dni');
    expect(submit()).toBeDisabled();
    expect(callsTo(fetchMock, 'POST')).toHaveLength(0);
  });

  it('shows the server message when it answers TOO_FAR', async () => {
    stubBackend({
      createResponse: () => jsonResponse({ code: 'TOO_FAR', message: 'too far' }, 422),
    });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('najwyżej 31 dni');
  });

  it('refuses the hour skipped by a clock change', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);

    await userEvent.selectOptions(screen.getByLabelText('Godzina rozpoczęcia'), '60');
    await userEvent.clear(screen.getByLabelText('Data'));
    await userEvent.type(screen.getByLabelText('Data'), '280327');

    expect(screen.getByRole('alert')).toHaveTextContent('zmiana czasu');
    expect(submit()).toBeDisabled();
  });

  it('does not offer the start times that are already past today, nor the ones too far ahead', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);
    await charger('EV-01');
    const option = (name: string) => screen.getByRole('option', { name }) as HTMLOptionElement;

    // Today it is 12:00 in London (BST: 13:00), so earlier times are past.
    await userEvent.clear(screen.getByLabelText('Data'));
    await userEvent.type(screen.getByLabelText('Data'), '010726');
    expect(option('09:00').disabled).toBe(true);
    expect(option('13:00').disabled).toBe(true);
    expect(option('13:30').disabled).toBe(false);

    // The last day: only the times up to the same hour as now are within 31 days.
    await userEvent.clear(screen.getByLabelText('Data'));
    await userEvent.type(screen.getByLabelText('Data'), '010826');
    expect(option('13:00').disabled).toBe(false);
    expect(option('13:30').disabled).toBe(true);
  });
});

describe('ReservationsSection: beyond the forecast', () => {
  // The default slot ends at 11:00 UTC on 2026-07-02.
  const warning = () => screen.queryByText(/nie mamy prognozy miksu energetycznego/);
  const confirmBox = () => screen.getByRole('checkbox', { name: /Rozumiem i chcę zarezerwować mimo to/ });

  it('shows no warning when the slot is inside the forecast', async () => {
    stubBackend({ forecastEnd: '2026-07-03T00:00:00.000Z' });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));

    expect(warning()).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('shows no warning when the slot ends exactly at the end of the forecast', async () => {
    stubBackend({ forecastEnd: '2026-07-02T11:00:00.000Z' });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));

    expect(warning()).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('warns and blocks booking until the user confirms', async () => {
    const { fetchMock } = stubBackend({ forecastEnd: '2026-07-02T10:00:00.000Z' });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));

    expect(await screen.findByText(/nie mamy prognozy miksu energetycznego/)).toBeVisible();
    expect(confirmBox()).not.toBeChecked();
    expect(submit()).toBeDisabled();

    await userEvent.click(confirmBox());
    expect(submit()).toBeEnabled();
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    await waitFor(() => expect(callsTo(fetchMock, 'POST')).toHaveLength(1));
  });

  it('withdraws the confirmation when the slot changes', async () => {
    stubBackend({ forecastEnd: '2026-07-02T10:00:00.000Z' });
    renderWithProviders(<ReservationsSection />);
    await userEvent.click(await charger('EV-01'));
    await userEvent.click(await screen.findByRole('checkbox', { name: /Rozumiem/ }));
    expect(submit()).toBeEnabled();

    await userEvent.selectOptions(screen.getByLabelText('Godzina rozpoczęcia'), '720');

    expect(confirmBox()).not.toBeChecked();
    expect(submit()).toBeDisabled();
  });

  it('warns when only part of the slot is beyond the forecast', async () => {
    stubBackend({ forecastEnd: '2026-07-02T10:00:00.000Z' });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));

    // The slot starts at 09:00 UTC, inside the forecast, but ends at 11:00 UTC.
    expect(await screen.findByText(/nie mamy prognozy miksu energetycznego/)).toBeVisible();
  });

  it('does not block booking when there is no forecast data', async () => {
    stubBackend({ forecastEnd: null });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));

    expect(warning()).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('does not block booking when the forecast cannot be loaded', async () => {
    stubBackend({ forecastEnd: 'fail' });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));

    expect(warning()).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });
});

describe('ReservationsSection: conflict', () => {
  const suggestions: Suggestion[] = [
    {
      kind: 'NEAREST_FREE_SLOT',
      chargerId: 'c1',
      charger: { code: 'EV-01', name: 'Jeden', location: 'Londyn' },
      start: '2026-07-02T11:00:00.000Z',
      end: '2026-07-02T13:00:00.000Z',
    },
    {
      kind: 'OTHER_CHARGER',
      chargerId: 'c2',
      charger: { code: 'EV-02', name: 'Dwa', location: 'Leeds' },
      start: DEFAULT_START,
      end: '2026-07-02T11:00:00.000Z',
    },
  ];

  const taken = () => jsonResponse({ code: 'SLOT_TAKEN', message: 'taken', details: { suggestions } }, 409);

  it('explains the conflict and offers suggestions', async () => {
    stubBackend({ createResponse: taken });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ta ładowarka jest już zajęta');
    expect(within(alert).getAllByRole('button')).toHaveLength(2);
    expect(within(alert).getByRole('button', { name: /EV-01, najbliższy wolny termin/ })).toBeVisible();
    expect(
      within(alert).getByRole('button', { name: /EV-02 \(Leeds\), wolna w tym terminie/ }),
    ).toBeVisible();
  });

  it('fills the form from a suggestion without booking it', async () => {
    const { fetchMock } = stubBackend({ createResponse: taken });
    renderWithProviders(<ReservationsSection />);
    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    await userEvent.click(await screen.findByRole('button', { name: /EV-01, najbliższy wolny termin/ }));

    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveValue('720');
    expect(screen.getByLabelText('Data')).toHaveValue('02.07.26');
    expect(await charger('EV-01')).toBeChecked();
    expect(screen.queryByText(/Ta ładowarka jest już zajęta/)).not.toBeInTheDocument();
    expect(callsTo(fetchMock, 'POST')).toHaveLength(1);
  });

  it('fills the form with a suggestion that starts on the half hour', async () => {
    const half: Suggestion = {
      kind: 'NEAREST_FREE_SLOT',
      chargerId: 'c1',
      charger: { code: 'EV-01', name: 'Jeden', location: 'Londyn' },
      start: '2026-07-02T10:30:00.000Z',
      end: '2026-07-02T12:30:00.000Z',
    };
    stubBackend({
      createResponse: () =>
        jsonResponse({ code: 'SLOT_TAKEN', message: 'taken', details: { suggestions: [half] } }, 409),
    });
    renderWithProviders(<ReservationsSection />);
    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    await userEvent.click(await screen.findByRole('button', { name: /najbliższy wolny termin/ }));

    // 10:30 UTC is 11:30 London time in July.
    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveDisplayValue('11:30');
  });

  it('switches charger when the suggestion is for another one', async () => {
    stubBackend({ createResponse: taken });
    renderWithProviders(<ReservationsSection />);
    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    await userEvent.click(await screen.findByRole('button', { name: /EV-02 \(Leeds\)/ }));

    expect(await charger('EV-02')).toBeChecked();
    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveValue('600');
  });

  it('shows other errors as a plain message', async () => {
    stubBackend({ createResponse: () => jsonResponse({ code: 'RATE_LIMITED', message: 'slow down' }, 429) });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('ReservationsSection: my reservations', () => {
  it('shows an empty state', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);

    expect(await screen.findByText('Nie masz jeszcze żadnych rezerwacji.')).toBeVisible();
  });

  it('lists reservations with charger and hours', async () => {
    stubBackend({ mine: [reservation()] });
    renderWithProviders(<ReservationsSection />);

    const item = (await screen.findByText('Londyn', { selector: '.hint' })).closest('li')!;
    expect(item).toHaveTextContent('EV-01');
    expect(item).toHaveTextContent('2 h');
  });

  it('lists what is still to come first, the nearest on top, and what is over last', async () => {
    stubBackend({
      mine: [
        reservation({ id: 'old', start: '2026-06-30T09:00:00.000Z', end: '2026-06-30T11:00:00.000Z' }),
        reservation({ id: 'far', start: '2026-07-10T09:00:00.000Z', end: '2026-07-10T11:00:00.000Z' }),
        reservation({ id: 'near', start: '2026-07-03T09:00:00.000Z', end: '2026-07-03T11:00:00.000Z' }),
      ],
    });
    renderWithProviders(<ReservationsSection />);

    const list = (await screen.findAllByRole('listitem')).filter((item) => item.matches('.reservation'));
    expect(list.map((item) => item.className.includes('over'))).toEqual([false, false, true]);
    expect(list[0]).toHaveTextContent('03.07');
    expect(list[1]).toHaveTextContent('10.07');
  });

  it('sends the anonymous token when loading the list', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);
    await screen.findByText('Nie masz jeszcze żadnych rezerwacji.');

    const [, init] = callsTo(fetchMock, 'GET').find(([url]) => url.includes('/api/reservations?'))!;
    expect((init!.headers as Record<string, string>)['Authorization']).toBe('Bearer test-anonymous-token');
  });

  it('marks finished reservations and offers no cancel button', async () => {
    stubBackend({
      mine: [reservation({ start: '2026-06-30T09:00:00.000Z', end: '2026-06-30T11:00:00.000Z' })],
    });
    renderWithProviders(<ReservationsSection />);

    expect(await screen.findByText('Zakończona')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Anuluj/ })).not.toBeInTheDocument();
  });

  it('marks a reservation in progress and offers no cancel button', async () => {
    stubBackend({
      mine: [reservation({ start: '2026-07-01T11:00:00.000Z', end: '2026-07-01T12:30:00.000Z' })],
    });
    renderWithProviders(<ReservationsSection />);

    expect(await screen.findByText('W trakcie')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Anuluj/ })).not.toBeInTheDocument();
  });

  it('takes the cancel button away by itself when the reservation starts', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW });
    // Starts half an hour from now.
    stubBackend({
      mine: [reservation({ start: '2026-07-01T12:30:00.000Z', end: '2026-07-01T13:30:00.000Z' })],
    });
    renderWithProviders(<ReservationsSection />);
    await screen.findByRole('button', { name: /Anuluj rezerwację EV-01/ });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(31 * 60_000);
    });

    expect(screen.getByText('W trakcie')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Anuluj rezerwację EV-01/ })).not.toBeInTheDocument();
  });

  it('marks a reservation as finished by itself when its end passes', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW });
    // Ends half an hour from now.
    stubBackend({
      mine: [reservation({ start: '2026-07-01T11:00:00.000Z', end: '2026-07-01T12:30:00.000Z' })],
    });
    renderWithProviders(<ReservationsSection />);
    await screen.findByText('W trakcie');
    expect(screen.queryByText('Zakończona')).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(31 * 60_000);
    });

    expect(screen.getByText('Zakończona')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Anuluj rezerwację EV-01/ })).not.toBeInTheDocument();
  });

  it('cancels a reservation and removes it from the list', async () => {
    const mine = [reservation()];
    const { fetchMock } = stubBackend({
      mine,
      deleteResponse: () => {
        mine.length = 0;
        return new Response(null, { status: 204 });
      },
    });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await screen.findByRole('button', { name: /Anuluj rezerwację EV-01/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, anuluj' }));

    await screen.findByText('Nie masz jeszcze żadnych rezerwacji.');
    // The button that was used is gone: the message says it is done and takes the focus.
    expect(await screen.findByText('Rezerwacja anulowana.')).toHaveFocus();
    expect(callsTo(fetchMock, 'DELETE')[0]![0]).toBe('http://localhost:3001/api/reservations/r1');
  });

  it('restores the reservation and warns when cancelling fails', async () => {
    stubBackend({
      mine: [reservation()],
      deleteResponse: () => jsonResponse({ code: 'NOT_FOUND', message: 'nope' }, 404),
    });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await screen.findByRole('button', { name: /Anuluj rezerwację EV-01/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, anuluj' }));

    expect(await screen.findByText(/Nie udało się anulować rezerwacji/)).toBeVisible();
    expect(await screen.findByRole('button', { name: /Anuluj rezerwację EV-01/ })).toBeVisible();
  });

  it('offers a retry when the list cannot be loaded', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
      if (url.includes('/calendar')) return jsonResponse({ reservations: [] });
      throw new TypeError('offline');
    });
    vi.stubGlobal('fetch', fetchMock);
    renderWithProviders(<ReservationsSection />);

    const retry = await screen.findByRole('button', { name: 'Spróbuj ponownie' });
    expect(retry).toBeVisible();
  });
});

describe('ReservationsSection: chargers', () => {
  it('shows an error with retry when chargers cannot be loaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/api/chargers')) throw new TypeError('offline');
        return jsonResponse({ reservations: [], total: 0, limit: 50, offset: 0 });
      }),
    );
    renderWithProviders(<ReservationsSection />);

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('button', { name: 'Spróbuj ponownie' })).toBeVisible();
  });
});

describe('ReservationsSection: pages of the list', () => {
  const first = reservation({ id: 'r1' });
  const second = reservation({
    id: 'r2',
    charger: { code: 'EV-02', name: 'Dwa', location: 'Leeds' },
    start: '2026-07-04T09:00:00.000Z',
    end: '2026-07-04T11:00:00.000Z',
  });

  function stubPages() {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
      if (url.includes('/calendar')) return jsonResponse({ reservations: [] });
      const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'));
      return jsonResponse({ reservations: offset === 0 ? [first] : [second], total: 2, limit: 1, offset });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('loads the next page when "Pokaż więcej" is pressed and then hides the button', async () => {
    const fetchMock = stubPages();
    renderWithProviders(<ReservationsSection />);
    await screen.findByRole('button', { name: /Anuluj rezerwację EV-01/ });
    expect(screen.queryByRole('button', { name: /Anuluj rezerwację EV-02/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Pokaż więcej' }));

    expect(await screen.findByRole('button', { name: /Anuluj rezerwację EV-02/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /Anuluj rezerwację EV-01/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Pokaż więcej' })).not.toBeInTheDocument();
    const listCalls = callsTo(fetchMock, 'GET').filter(([url]) => url.includes('/api/reservations?'));
    expect(listCalls.map(([url]) => new URL(url, 'http://localhost').searchParams.get('offset'))).toEqual([
      '0',
      '1',
    ]);
  });

  it('offers no "Pokaż więcej" when the whole list fits on one page', async () => {
    stubBackend({ mine: [first] });
    renderWithProviders(<ReservationsSection />);
    await screen.findByRole('button', { name: /Anuluj rezerwację EV-01/ });

    expect(screen.queryByRole('button', { name: 'Pokaż więcej' })).not.toBeInTheDocument();
  });
});

describe('reservations of a plan', () => {
  const planned = [
    reservation({
      id: 'r2',
      planId: 'p1',
      plan: { part: 2, total: 2 },
      start: '2026-07-04T09:00:00.000Z',
      end: '2026-07-04T10:00:00.000Z',
      hours: 1,
    }),
    reservation({ id: 'r1', planId: 'p1', plan: { part: 1, total: 2 } }),
    reservation({ id: 'r3', start: '2026-07-05T09:00:00.000Z', end: '2026-07-05T10:00:00.000Z', hours: 1 }),
  ];

  it('shows the position of each part the server gives and leaves single reservations alone', async () => {
    stubBackend({ mine: planned });
    renderWithProviders(<ReservationsSection />);

    expect(await screen.findByText('Plan, część 1 z 2')).toBeVisible();
    expect(screen.getByText('Plan, część 2 z 2')).toBeVisible();
    expect(screen.getAllByText(/^Plan, część/)).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /Anuluj rezerwację/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Anuluj cały plan/ })).toHaveLength(2);
  });

  it('removes every part of the plan at once when it is cancelled', async () => {
    const mine = [...planned];
    const { fetchMock } = stubBackend({
      mine,
      deleteResponse: () => {
        mine.splice(0, mine.length, planned[2]!);
        return new Response(null, { status: 204 });
      },
    });
    renderWithProviders(<ReservationsSection />);

    const [first] = await screen.findAllByRole('button', { name: /Anuluj cały plan/ });
    await userEvent.click(first!);
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, anuluj' }));

    await waitFor(() => expect(screen.queryByText(/^Plan, część/)).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Anuluj rezerwację/ })).toBeVisible();
    expect(await screen.findByText(/Plan anulowany/)).toHaveFocus();
    expect(callsTo(fetchMock, 'DELETE')).toHaveLength(1);
  });

  it('restores the whole plan when cancelling fails', async () => {
    stubBackend({
      mine: planned,
      deleteResponse: () => jsonResponse({ code: 'NOT_FOUND', message: 'nope' }, 404),
    });
    renderWithProviders(<ReservationsSection />);

    const [first] = await screen.findAllByRole('button', { name: /Anuluj cały plan/ });
    await userEvent.click(first!);
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, anuluj' }));

    expect(await screen.findByText(/Nie udało się anulować rezerwacji/)).toBeVisible();
    expect(await screen.findAllByRole('button', { name: /Anuluj cały plan/ })).toHaveLength(2);
  });
});

describe('confirmations', () => {
  it('asks before reserving and says what is reserved', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);
    await userEvent.click(await charger('EV-01'));

    await userEvent.click(submit());

    const dialog = screen.getByRole('alertdialog', { name: 'Potwierdź rezerwację' });
    expect(dialog).toHaveTextContent('EV-01 (Londyn, Londyn)');
    expect(dialog).toHaveTextContent('2 h');
    expect(callsTo(fetchMock, 'POST')).toHaveLength(0);
  });

  it('reserves nothing when the answer is no', async () => {
    const { fetchMock } = stubBackend();
    renderWithProviders(<ReservationsSection />);
    await userEvent.click(await charger('EV-01'));
    await userEvent.click(submit());

    await userEvent.click(screen.getByRole('button', { name: 'Nie, wróć' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(callsTo(fetchMock, 'POST')).toHaveLength(0);
  });

  it('asks before cancelling a reservation, and cancels nothing on no', async () => {
    const { fetchMock } = stubBackend({ mine: [reservation()] });
    renderWithProviders(<ReservationsSection />);

    await userEvent.click(await screen.findByRole('button', { name: /Anuluj rezerwację EV-01/ }));
    expect(screen.getByRole('alertdialog', { name: 'Potwierdź anulowanie' })).toHaveTextContent(
      'Anulować rezerwację EV-01',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Nie, wróć' }));

    expect(callsTo(fetchMock, 'DELETE')).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Anuluj rezerwację EV-01/ })).toBeVisible();
  });
});

describe('city and chargers', () => {
  it('offers the cities in a drop-down and shows the chargers of the chosen one', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);

    const select = await screen.findByLabelText('Miasto');
    await screen.findByRole('option', { name: 'Leeds' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Londyn', 'Leeds']);
    expect(await screen.findByRole('radio', { name: /EV-01/ })).toBeVisible();
    expect(screen.queryByRole('radio', { name: /EV-02/ })).not.toBeInTheDocument();

    await userEvent.selectOptions(select, 'Leeds');

    expect(screen.getByRole('radio', { name: /EV-02/ })).toBeVisible();
    expect(screen.queryByRole('radio', { name: /EV-01/ })).not.toBeInTheDocument();
  });

  it('forgets the charger when the city is changed', async () => {
    stubBackend();
    renderWithProviders(<ReservationsSection />);
    await userEvent.click(await charger('EV-01'));

    await userEvent.selectOptions(screen.getByLabelText('Miasto'), 'Leeds');

    expect(screen.getByRole('radio', { name: /EV-02/ })).not.toBeChecked();
    expect(submit()).toBeDisabled();
  });
});
