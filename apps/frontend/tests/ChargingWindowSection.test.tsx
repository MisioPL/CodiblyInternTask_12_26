import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChargingWindowSection } from '../src/features/charging-window/ChargingWindowSection';
import { jsonResponse, makeWindowResult, withAvailability } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => {
  vi.unstubAllGlobals();
});

const submitButton = () => screen.getByRole('button', { name: 'Znajdź najlepsze okno' });

describe('ChargingWindowSection', () => {
  it('shows the plan controls at once, without any plans', () => {
    vi.stubGlobal('fetch', withAvailability(vi.fn(async () => jsonResponse({ chargers: [] }))));

    renderWithProviders(<ChargingWindowSection />);

    expect(screen.getByRole('button', { name: /Plan z przerwami/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Miasto planu')).toBeInTheDocument();
    expect(screen.queryByText('Sprawdzam plany')).not.toBeInTheDocument();
  });

  it('does not call the API until the form is submitted', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', withAvailability(fetchMock));

    renderWithProviders(<ChargingWindowSection />);

    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('charging-window'), expect.anything());
    expect(screen.queryByText(/Najlepsze okno ładowania \(/)).not.toBeInTheDocument();
  });

  it('requests the window for the chosen hours', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()));
    vi.stubGlobal('fetch', withAvailability(fetchMock));
    renderWithProviders(<ChargingWindowSection />);

    fireEvent.change(screen.getByLabelText(/Czas ładowania/), { target: { value: '4' } });
    await userEvent.click(submitButton());

    await screen.findByText('66,0%', { selector: '.window-result__value' });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3001/api/charging-window?hours=4',
      expect.anything(),
    );
  });

  it('sends the selected sources', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()));
    vi.stubGlobal('fetch', withAvailability(fetchMock));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Woda' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Atom' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Biomasa' }));
    await userEvent.click(submitButton());

    await screen.findByText('66,0%', { selector: '.window-result__value' });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      'http://localhost:3001/api/charging-window?hours=3&sources=wind%2Csolar',
    );
  });

  it('shows a loading message while searching', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    expect(await screen.findByRole('status')).toHaveTextContent('Szukam najlepszego okna');
    expect(submitButton()).toBeDisabled();
  });

  it('shows the start, end and clean share of the best window', async () => {
    vi.stubGlobal('fetch', withAvailability(vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()))));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    expect(await screen.findByText('66,0%', { selector: '.window-result__value' })).toBeInTheDocument();
    expect(screen.getByText(/03:30 – 06:30/, { selector: '.window-result__range' })).toBeInTheDocument();
    expect(screen.getByText('Najlepsze okno ładowania (3 h)')).toBeInTheDocument();
    expect(screen.getByText('średni udział czystej energii')).toBeInTheDocument();
  });

  it('compares with starting now and with the worst window', async () => {
    vi.stubGlobal('fetch', withAvailability(vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()))));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    await screen.findByText('Start od teraz');
    expect(screen.getByText('40,0%')).toBeInTheDocument();
    expect(screen.getByText(/10:00 – 13:00 · o 26,0 p\.p\. mniej/)).toBeInTheDocument();
    expect(screen.getByText('Najgorsze okno')).toBeInTheDocument();
    expect(screen.getByText('20,0%')).toBeInTheDocument();
    expect(screen.getByText(/12:00 – 15:00 · o 46,0 p\.p\. mniej/)).toBeInTheDocument();
  });

  it('says so when there is no forecast data for starting now', async () => {
    const result = makeWindowResult();
    result.comparison.fromNow = null;
    vi.stubGlobal('fetch', withAvailability(vi.fn().mockResolvedValue(jsonResponse(result))));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    expect(await screen.findByText('brak danych prognozy na ten termin')).toBeInTheDocument();
    expect(screen.getByText('Najgorsze okno')).toBeInTheDocument();
  });

  it('warns that the forecast is cut short and says where it ends', async () => {
    const result = makeWindowResult({
      searchRange: { until: '2026-12-05T03:00:00.000Z', complete: false },
    });
    vi.stubGlobal('fetch', withAvailability(vi.fn().mockResolvedValue(jsonResponse(result))));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent('Prognoza obejmuje dane tylko do');
    expect(note).toHaveTextContent('03:00');
  });

  it('shows no data-range warning when the forecast is complete', async () => {
    vi.stubGlobal('fetch', withAvailability(vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()))));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    await screen.findByText('66,0%', { selector: '.window-result__value' });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('does not claim the window is worse when it is just as good', async () => {
    const result = makeWindowResult();
    result.comparison.worst = { ...result.comparison.worst, cleanShare: 66 };
    vi.stubGlobal('fetch', withAvailability(vi.fn().mockResolvedValue(jsonResponse(result))));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    await screen.findByText('Najgorsze okno');
    expect(screen.queryByText(/12:00 – 15:00 · o/)).not.toBeInTheDocument();
  });

  it('draws the context chart next to the result', async () => {
    vi.stubGlobal('fetch', withAvailability(vi.fn().mockResolvedValue(jsonResponse(makeWindowResult()))));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    expect(
      await screen.findByRole('img', { name: 'Udział czystej energii wokół najlepszego okna' }),
    ).toBeInTheDocument();
  });

  it('shows a clear message when there is not enough forecast data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ code: 'NOT_ENOUGH_DATA', message: 'x' }, 422)),
    );
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Brak wystarczających danych prognozy');
  });

  it('shows a message when the energy provider is down', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ code: 'UPSTREAM_ERROR', message: 'x' }, 502)),
    );
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('chwilowo niedostępny');
  });

  it('shows a network message when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Brak połączenia z serwerem');
  });

  it('does not show a result when the request failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ code: 'INTERNAL_ERROR', message: 'x' }, 500)),
    );
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());

    await screen.findByRole('alert');
    expect(screen.queryByText('średni udział czystej energii')).not.toBeInTheDocument();
  });

  it('recovers when the user retries after an error', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: 'INTERNAL_ERROR', message: 'x' }, 500))
      .mockResolvedValueOnce(jsonResponse(makeWindowResult()));
    vi.stubGlobal('fetch', withAvailability(fetchMock));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());
    await userEvent.click(await screen.findByRole('button', { name: 'Spróbuj ponownie' }));

    expect(await screen.findByText('66,0%', { selector: '.window-result__value' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('searches again with new parameters', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(makeWindowResult()))
      .mockResolvedValueOnce(jsonResponse(makeWindowResult({ hours: 5, cleanShare: 58 })));
    vi.stubGlobal('fetch', withAvailability(fetchMock));
    renderWithProviders(<ChargingWindowSection />);

    await userEvent.click(submitButton());
    await screen.findByText('66,0%', { selector: '.window-result__value' });
    fireEvent.change(screen.getByLabelText(/Czas ładowania/), { target: { value: '5' } });
    await userEvent.click(submitButton());

    expect(await screen.findByText('58,0%')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1]![0]).toBe('http://localhost:3001/api/charging-window?hours=5');
  });
});
