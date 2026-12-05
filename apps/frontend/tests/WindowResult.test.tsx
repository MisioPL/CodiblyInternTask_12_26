import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WindowResult } from '../src/features/charging-window/WindowResult';
import { makeWindowResult } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

const TIES = [
  { start: '2026-12-05T10:00:00.000Z', end: '2026-12-05T13:00:00.000Z', cleanShare: 66 },
  { start: '2026-12-06T01:00:00.000Z', end: '2026-12-06T04:00:00.000Z', cleanShare: 66 },
];

describe('WindowResult: windows that tie with the best one', () => {
  it('shows nothing extra when the best window is the only one', () => {
    renderWithProviders(<WindowResult result={makeWindowResult()} onBook={vi.fn()} />);

    expect(screen.queryByText(/Tyle samo daje/)).not.toBeInTheDocument();
  });

  it('lists every tied window with its share and range', () => {
    renderWithProviders(<WindowResult result={makeWindowResult({ ties: TIES })} onBook={vi.fn()} />);

    expect(screen.getByText('Tyle samo daje też (2):')).toBeInTheDocument();
    expect(screen.getByText('05.12.26, 10:00 – 13:00')).toBeInTheDocument();
    expect(screen.getByText('06.12.26, 01:00 – 04:00')).toBeInTheDocument();
  });

  it('books the tied window that was chosen', async () => {
    const onBook = vi.fn();
    renderWithProviders(<WindowResult result={makeWindowResult({ ties: TIES })} onBook={onBook} />);

    await userEvent.click(screen.getByRole('button', { name: /Zarezerwuj okno 06\.12\.26/ }));

    expect(onBook).toHaveBeenCalledWith({ start: '2026-12-06T01:00:00.000Z', hours: 3 });
  });

  it('offers no booking where booking is not possible', () => {
    renderWithProviders(<WindowResult result={makeWindowResult({ ties: TIES })} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
