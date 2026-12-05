import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { renderWithProviders } from './renderWithProviders';

// A part of the page that fails to draw for as long as `broken.now` is true.
const broken = { now: true };
function Fragile() {
  if (broken.now) throw new Error('chart exploded');
  return <p>Wykres działa</p>;
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    broken.now = true;
    // React reports a caught error on the console; it is expected here.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows a message instead of a blank page when a part fails to draw', () => {
    renderWithProviders(
      <ErrorBoundary>
        <Fragile />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Ta część strony przestała działać');
    expect(screen.getByRole('button', { name: 'Spróbuj ponownie' })).toBeVisible();
  });

  it('leaves the other parts of the page working', () => {
    renderWithProviders(
      <>
        <ErrorBoundary>
          <Fragile />
        </ErrorBoundary>
        <ErrorBoundary>
          <p>Kalendarz działa</p>
        </ErrorBoundary>
      </>,
    );

    expect(screen.getByText('Kalendarz działa')).toBeVisible();
  });

  it('draws the part again when the user tries again', async () => {
    renderWithProviders(
      <ErrorBoundary>
        <Fragile />
      </ErrorBoundary>,
    );
    broken.now = false;

    await userEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));

    expect(screen.getByText('Wykres działa')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps showing the message when the part still fails', async () => {
    renderWithProviders(
      <ErrorBoundary>
        <Fragile />
      </ErrorBoundary>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));

    expect(screen.getByRole('alert')).toBeVisible();
  });

  it('shows what it wraps when nothing fails', () => {
    broken.now = false;
    renderWithProviders(
      <ErrorBoundary>
        <p>Wszystko gra</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText('Wszystko gra')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
