import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { WindowResult } from '../src/features/charging-window/WindowResult';
import { jsonResponse, makeAvailability, makeWindowResult } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

const CHARGERS = [{ id: 'c1', code: 'EV-01', name: 'Jeden', location: 'Londyn' }];

function stubBackend(window = makeWindowResult()) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/api/charging-window/available')) return jsonResponse(makeAvailability());
      if (url.includes('/api/charging-window')) return jsonResponse(window);
      if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
      if (url.includes('/api/reservations')) return jsonResponse({ reservations: [] });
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
  it('fills the reservation form with the best window', async () => {
    stubBackend(
      makeWindowResult({ start: '2026-12-05T04:00:00.000Z', end: '2026-12-05T08:00:00.000Z', hours: 4 }),
    );
    renderWithProviders(<App />);

    await userEvent.click(await findWindow());

    expect(screen.getByLabelText('Data')).toHaveValue('2026-12-05');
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
    for (const radio of within(form).queryAllByRole('radio')) expect(radio).not.toBeChecked();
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
