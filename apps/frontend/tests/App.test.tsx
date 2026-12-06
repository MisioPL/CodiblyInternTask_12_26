import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('renders the app title', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );

    renderWithProviders(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'EV Charging Planner' })).toBeInTheDocument();
  });
});
