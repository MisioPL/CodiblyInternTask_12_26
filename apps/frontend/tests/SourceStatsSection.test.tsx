import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SourceStatsSection } from '../src/features/source-stats/SourceStatsSection';
import { jsonResponse, makeIntervals } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SourceStatsSection', () => {
  it('shows a loading message while the request is in flight', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );

    renderWithProviders(<SourceStatsSection />);

    expect(screen.getByRole('status')).toHaveTextContent('Ładowanie danych');
  });

  it('offers every source and selects wind by default', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );

    renderWithProviders(<SourceStatsSection />);

    expect(screen.getAllByRole('checkbox')).toHaveLength(9);
    expect(screen.getByRole('checkbox', { name: 'Wiatr' })).toBeChecked();
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(1);
  });

  it('shows the summary and chart for the selected source', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeIntervals())));

    renderWithProviders(<SourceStatsSection />);

    await screen.findByRole('table');
    const summary = within(document.querySelector<HTMLElement>('.summary')!);
    expect(summary.getByText('20.0%')).toBeInTheDocument();
    expect(summary.getByText('30.0%')).toBeInTheDocument();
    expect(summary.getByText('10.0%')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Udział źródła Wiatr w kolejnych godzinach' }),
    ).toBeInTheDocument();
  });

  it('recalculates the summary after swapping the source', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeIntervals())));
    const user = userEvent.setup();

    renderWithProviders(<SourceStatsSection />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('checkbox', { name: 'Gaz' }));
    await user.click(screen.getByRole('checkbox', { name: 'Wiatr' }));

    expect(screen.getByRole('checkbox', { name: 'Gaz' })).toBeChecked();
    expect(screen.getByRole('img', { name: /Gaz/ })).toBeInTheDocument();
    const average = screen.getByText('Średnia').closest('div')!;
    expect(within(average).getByText('76.7%')).toBeInTheDocument();
  });

  it('adds up several sources and says so', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeIntervals())));
    const user = userEvent.setup();

    renderWithProviders(<SourceStatsSection />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('checkbox', { name: 'Gaz' }));

    // Wind plus gas is everything but solar: 100, 100 and 90 per cent.
    const average = screen.getByText('Średnia').closest('div')!;
    expect(within(average).getByText('96.7%')).toBeInTheDocument();
    expect(screen.getByText(/sumy zaznaczonych/)).toBeInTheDocument();
  });

  it('clears down to one source and selects all again', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeIntervals())));
    const user = userEvent.setup();

    renderWithProviders(<SourceStatsSection />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Zaznacz wszystkie' }));
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(9);

    await user.click(screen.getByRole('button', { name: /Wyczyść/ }));

    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(1);
  });

  it('requests the data only once when switching sources', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(makeIntervals()));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    renderWithProviders(<SourceStatsSection />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('checkbox', { name: 'Słońce' }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says so when there is no data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ dates: [], intervals: [] })));

    renderWithProviders(<SourceStatsSection />);

    expect(await screen.findByText('Brak danych do wyświetlenia.')).toBeInTheDocument();
  });

  it('shows a message mapped from the error code and allows a retry', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: 'UPSTREAM_ERROR', message: 'x' }, 502))
      .mockResolvedValueOnce(jsonResponse(makeIntervals()));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    renderWithProviders(<SourceStatsSection />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dostawca danych o energii jest chwilowo niedostępny',
    );
    await user.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows a network message when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    renderWithProviders(<SourceStatsSection />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Brak połączenia z serwerem');
  });

  describe('the chart as a table for a screen reader', () => {
    it('has a row per slot with data and a column for the share of the source in the mix', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeIntervals())));

      renderWithProviders(<SourceStatsSection />);

      const table = await screen.findByRole('table', { name: 'Udział źródła Wiatr w kolejnych godzinach' });
      const rows = within(table).getAllByRole('row');
      expect(rows.length).toBeGreaterThan(1);
      expect(within(table).getByRole('columnheader', { name: 'Początek przedziału' })).toBeInTheDocument();
      expect(
        within(table).getByRole('columnheader', { name: 'Wiatr – udział w miksie' }),
      ).toBeInTheDocument();
      // Every row has a time as its header and a percentage in its cell.
      for (const row of rows.slice(1)) {
        expect(within(row).getByRole('rowheader')).toBeInTheDocument();
        for (const cell of within(row).getAllByRole('cell')) {
          expect(cell).toHaveTextContent(/^(\d+\.\d%|–)$/);
        }
      }
    });

    it('has one column for each chosen source, and no total', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeIntervals())));
      renderWithProviders(<SourceStatsSection />);
      await screen.findByRole('table');

      await userEvent.click(screen.getByRole('checkbox', { name: 'Gaz' }));

      const table = await screen.findByRole('table', { name: /Gaz/ });
      expect(within(table).queryByRole('columnheader', { name: /^Razem:/ })).not.toBeInTheDocument();
      expect(
        within(table).getByRole('columnheader', { name: 'Wiatr – udział w miksie' }),
      ).toBeInTheDocument();
      expect(within(table).getByRole('columnheader', { name: 'Gaz – udział w miksie' })).toBeInTheDocument();
    });
  });
});
