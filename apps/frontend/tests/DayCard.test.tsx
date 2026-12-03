import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DayCard } from '../src/features/energy-mix/DayCard';
import { makeDay } from './fixtures';

describe('DayCard', () => {
  it('shows the clean energy share', () => {
    render(<DayCard day={makeDay({ cleanShare: 35.9 })} isCleanest={false} />);

    expect(screen.getByText('35.9%')).toBeInTheDocument();
    expect(screen.getByText('czystej energii')).toBeInTheDocument();
  });

  it('marks the cleanest day with a badge', () => {
    render(<DayCard day={makeDay()} isCleanest />);

    expect(screen.getByText('Najczystszy dzień')).toBeInTheDocument();
  });

  it('does not show the badge for other days', () => {
    render(<DayCard day={makeDay()} isCleanest={false} />);

    expect(screen.queryByText('Najczystszy dzień')).not.toBeInTheDocument();
  });

  it('warns when the day has missing intervals', () => {
    render(
      <DayCard day={makeDay({ slots: 45, expectedSlots: 48, complete: false })} isCleanest={false} />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Niepełne dane: 45 z 48 przedziałów');
  });

  it('shows no warning for a complete day', () => {
    render(<DayCard day={makeDay()} isCleanest={false} />);

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows "Brak danych" instead of a percentage when there is no data', () => {
    render(
      <DayCard
        day={makeDay({ cleanShare: null, mix: [], slots: 0, complete: false })}
        isCleanest={false}
      />,
    );

    expect(screen.getByText('Brak danych')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
