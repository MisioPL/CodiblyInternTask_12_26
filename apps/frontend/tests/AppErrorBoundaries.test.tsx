import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { renderWithProviders } from './renderWithProviders';

// One section of the page that cannot be drawn.
vi.mock('../src/features/energy-mix/EnergyMixSection', () => ({
  EnergyMixSection: () => {
    throw new Error('the mix chart exploded');
  },
}));

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => undefined)),
  );
  // React reports a caught error on the console; it is expected here.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('App: a section that fails to draw', () => {
  it('shows a message in its place', () => {
    renderWithProviders(<App />);

    expect(screen.getByRole('alert')).toHaveTextContent('Ta część strony przestała działać');
  });

  it('leaves the title and the other sections working', () => {
    renderWithProviders(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'EV Charging Planner' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Najlepsze okno ładowania' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Rezerwacja ładowarki' })).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
});
