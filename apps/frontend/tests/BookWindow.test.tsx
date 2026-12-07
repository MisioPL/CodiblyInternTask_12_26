import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { WindowResult } from '../src/features/charging-window/WindowResult';
import { jsonResponse, makeAvailability, makePlan, makeWindowResult } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

const CHARGERS = [
  { id: 'c1', code: 'EV-01', name: 'Jeden', location: 'Londyn', city: 'Londyn' },
  { id: 'c2', code: 'EV-02', name: 'Dwa', location: 'Leeds', city: 'Leeds' },
];

function stubBackend(window = makeWindowResult(), availability = makeAvailability()) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/api/charging-window/available')) return jsonResponse(availability);
      if (url.includes('/api/charging-window')) return jsonResponse(window);
      if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
      if (url.includes('/api/reservations'))
        return jsonResponse({ reservations: [], total: 0, limit: 50, offset: 0 });
      return new Promise<Response>(() => undefined);
    }),
  );
}

const findWindow = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));
  return screen.findByRole('button', { name: 'Zarezerwuj to okno' });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-04T12:00:00.000Z') });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WindowResult', () => {
  it('has no booking button without a handler', () => {
    renderWithProviders(<WindowResult result={makeWindowResult()} />);
    expect(screen.queryByRole('button', { name: 'Zarezerwuj to okno' })).not.toBeInTheDocument();
  });

  it('passes the result to the handler when the button is clicked', async () => {
    const onBook = vi.fn();
    const result = makeWindowResult();
    renderWithProviders(<WindowResult result={result} onBook={onBook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Zarezerwuj to okno' }));

    expect(onBook).toHaveBeenCalledExactlyOnceWith({ start: result.start, hours: result.hours });
  });
});

describe('book this window', () => {
  it('moves the focus into the reservation form, where the page scrolls to', async () => {
    stubBackend();
    renderWithProviders(<App />);
    const button = await findWindow();
    // The form is rendered once the chargers are known.
    await screen.findByLabelText('Miasto');

    await userEvent.click(button);

    expect(screen.getByLabelText('Miasto')).toHaveFocus();
  });

  it('opens the reservation form again when it was folded away', async () => {
    stubBackend();
    renderWithProviders(<App />);
    const button = await findWindow();
    await screen.findByLabelText('Miasto');
    await userEvent.click(screen.getByRole('button', { name: 'Rezerwacja ładowarki' }));
    expect(screen.getByLabelText('Miasto')).not.toBeVisible();

    await userEvent.click(button);

    expect(screen.getByLabelText('Miasto')).toBeVisible();
    expect(screen.getByLabelText('Miasto')).toHaveFocus();
  });

  it('fills the reservation form with the best window', async () => {
    stubBackend(
      makeWindowResult({ start: '2026-12-05T04:00:00.000Z', end: '2026-12-05T08:00:00.000Z', hours: 4 }),
    );
    renderWithProviders(<App />);

    await userEvent.click(await findWindow());

    expect(screen.getByLabelText('Data')).toHaveValue('05.12.26');
    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveValue('240');
    expect(screen.getByLabelText('Czas ładowania')).toHaveValue('4');
  });

  it('books a window that starts on the half hour exactly as it is', async () => {
    stubBackend(makeWindowResult({ start: '2026-12-05T03:30:00.000Z' }));
    renderWithProviders(<App />);

    await userEvent.click(await findWindow());

    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveValue('210');
    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveDisplayValue('03:30');
  });

  it('does not pick a charger or send anything', async () => {
    stubBackend();
    renderWithProviders(<App />);

    await userEvent.click(await findWindow());

    const form = screen.getByLabelText('Data').closest('form')!;
    const radios = await within(form).findAllByRole('radio');
    expect(radios).toHaveLength(1);
    for (const radio of radios) expect(radio).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Zarezerwuj' })).toBeDisabled();
    const posts = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts).toHaveLength(0);
  });

  it('overwrites earlier manual input with a newer window', async () => {
    stubBackend(makeWindowResult({ start: '2026-12-05T04:00:00.000Z' }));
    renderWithProviders(<App />);
    await userEvent.click(await findWindow());
    await userEvent.selectOptions(screen.getByLabelText('Godzina rozpoczęcia'), '540');

    await userEvent.click(screen.getByRole('button', { name: 'Zarezerwuj to okno' }));

    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveValue('240');
  });
});

describe('book from the availability panel', () => {
  it('fills the form with the charger, the time and the length of the offer', async () => {
    stubBackend(
      makeWindowResult(),
      makeAvailability({
        ideal: {
          start: '2026-12-05T03:30:00.000Z',
          end: '2026-12-05T06:30:00.000Z',
          cleanShare: 66,
          available: false,
          chargerIds: [],
        },
        bestAvailable: null,
        idealShorter: {
          start: '2026-12-05T04:30:00.000Z',
          end: '2026-12-05T06:30:00.000Z',
          cleanShare: 68,
          hours: 2,
          chargerIds: ['c2'],
        },
      }),
    );
    renderWithProviders(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Zarezerwuj EV-02' }));

    expect(screen.getByLabelText('Data')).toHaveValue('05.12.26');
    expect(screen.getByLabelText('Godzina rozpoczęcia')).toHaveDisplayValue('04:30');
    expect(screen.getByLabelText('Czas ładowania')).toHaveValue('2');
    expect(await screen.findByRole('radio', { name: /EV-02/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /EV-01/ })).not.toBeInTheDocument();
  });

  it('does not select a charger for the plain "book this window" button', async () => {
    stubBackend();
    renderWithProviders(<App />);

    await userEvent.click(await findWindow());

    const form = screen.getByLabelText('Data').closest('form')!;
    const radios = await within(form).findAllByRole('radio');
    expect(radios).toHaveLength(1);
    for (const radio of radios) expect(radio).not.toBeChecked();
  });
});

describe('availability after a reservation', () => {
  it('is checked again once a reservation has been made', async () => {
    const availabilityCalls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('/api/charging-window/available')) {
          availabilityCalls.push(url);
          return jsonResponse(makeAvailability());
        }
        if (url.includes('/api/charging-plan')) return jsonResponse(makePlan());
        if (url.includes('/api/charging-window')) return jsonResponse(makeWindowResult());
        if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
        if (init?.method === 'POST') {
          return jsonResponse(
            {
              id: 'r1',
              chargerId: 'c1',
              charger: { code: 'EV-01', name: 'Jeden', location: 'Londyn', city: 'Londyn' },
              start: '2026-12-05T04:00:00.000Z',
              end: '2026-12-05T06:00:00.000Z',
              hours: 2,
              planId: null,
              plan: null,
              createdAt: '2026-12-04T12:00:00.000Z',
            },
            201,
          );
        }
        if (url.includes('/api/reservations'))
          return jsonResponse({ reservations: [], total: 0, limit: 50, offset: 0 });
        return new Promise<Response>(() => undefined);
      }),
    );
    renderWithProviders(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Znajdź najlepsze okno' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Zarezerwuj EV-01' }));
    expect(availabilityCalls).toHaveLength(1);

    await userEvent.click(await screen.findByRole('radio', { name: /EV-01/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Zarezerwuj' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj' }));

    await screen.findByText(/Zarezerwowano EV-01/);
    await waitFor(() => expect(availabilityCalls).toHaveLength(2));
  });
});
