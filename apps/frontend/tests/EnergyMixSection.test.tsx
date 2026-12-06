import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EnergyMixSection } from '../src/features/energy-mix/EnergyMixSection';
import { jsonResponse, makeEnergyMix } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('EnergyMixSection', () => {
  it('shows a loading message while the request is in flight', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );

    renderWithProviders(<EnergyMixSection />);

    expect(screen.getByRole('status')).toHaveTextContent('Ładowanie danych');
  });

  it('gives the chart to a screen reader as a table with a row per day and a column per fuel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeEnergyMix())));

    renderWithProviders(<EnergyMixSection />);

    const table = await screen.findByRole('table', { name: 'Miks energetyczny w kolejnych dniach' });
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 3);
    expect(within(table).getByRole('columnheader', { name: 'Wiatr' })).toBeInTheDocument();
    expect(within(table).getAllByRole('rowheader')).toHaveLength(3);
  });

  it('renders a card per day and marks the cleanest one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeEnergyMix())));

    renderWithProviders(<EnergyMixSection />);

    expect(await screen.findByText('60.0%', { selector: '.day-card__value' })).toBeInTheDocument();
    expect(screen.getByText('30.0%', { selector: '.day-card__value' })).toBeInTheDocument();
    expect(screen.getByText('45.0%', { selector: '.day-card__value' })).toBeInTheDocument();
    expect(screen.getAllByText('Najczystszy dzień')).toHaveLength(1);
    expect(screen.queryByText('Ładowanie danych…')).not.toBeInTheDocument();
  });

  it('renders the chart once data has loaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeEnergyMix())));

    renderWithProviders(<EnergyMixSection />);

    expect(
      await screen.findByRole('img', { name: 'Miks energetyczny w kolejnych dniach' }),
    ).toBeInTheDocument();
  });

  it('warns about the incomplete day', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeEnergyMix())));

    renderWithProviders(<EnergyMixSection />);

    expect(await screen.findByText(/Niepełne dane: 45 z 48/)).toBeInTheDocument();
  });

  it('shows no badge when there is no cleanest day', async () => {
    const empty = makeEnergyMix({ cleanestDate: null });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(empty)));

    renderWithProviders(<EnergyMixSection />);

    await screen.findByText('60.0%', { selector: '.day-card__value' });
    expect(screen.queryByText('Najczystszy dzień')).not.toBeInTheDocument();
  });

  it('shows a message mapped from the error code when the upstream is down', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ code: 'UPSTREAM_ERROR', message: 'x' }, 502)),
    );

    renderWithProviders(<EnergyMixSection />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dostawca danych o energii jest chwilowo niedostępny',
    );
    expect(screen.queryByText('Najczystszy dzień')).not.toBeInTheDocument();
  });

  it('shows a network message when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    renderWithProviders(<EnergyMixSection />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Brak połączenia z serwerem');
  });

  it('recovers after the user retries', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: 'INTERNAL_ERROR', message: 'x' }, 500))
      .mockResolvedValueOnce(jsonResponse(makeEnergyMix()));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    renderWithProviders(<EnergyMixSection />);
    await user.click(await screen.findByRole('button', { name: 'Spróbuj ponownie' }));

    expect(await screen.findByText('60.0%', { selector: '.day-card__value' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
