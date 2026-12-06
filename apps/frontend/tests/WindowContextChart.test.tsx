import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WindowContextChart } from '../src/features/charging-window/WindowContextChart';
import { renderWithProviders } from './renderWithProviders';

const CONTEXT = [
  { from: '2026-12-05T02:00:00.000Z', cleanShare: 40 },
  { from: '2026-12-05T02:30:00.000Z', cleanShare: 70 },
  { from: '2026-12-05T03:00:00.000Z', cleanShare: 65 },
  { from: '2026-12-05T03:30:00.000Z', cleanShare: 30 },
];

describe('WindowContextChart', () => {
  it('gives the chart to a screen reader as a table, one row per half hour', () => {
    renderWithProviders(
      <WindowContextChart
        context={CONTEXT}
        start="2026-12-05T02:30:00.000Z"
        end="2026-12-05T03:30:00.000Z"
      />,
    );

    const table = screen.getByRole('table', { name: 'Udział czystej energii wokół najlepszego okna' });

    expect(within(table).getAllByRole('row')).toHaveLength(1 + 4);
    expect(within(table).getByRole('columnheader', { name: 'Czysta energia' })).toBeInTheDocument();
  });

  it('says which of the half hours are in the chosen window', () => {
    renderWithProviders(
      <WindowContextChart
        context={CONTEXT}
        start="2026-12-05T02:30:00.000Z"
        end="2026-12-05T03:30:00.000Z"
      />,
    );

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    const inWindow = rows.map((row) => within(row).getAllByRole('cell')[1]!.textContent);

    expect(inWindow).toEqual(['', 'tak', 'tak', '']);
  });
});
