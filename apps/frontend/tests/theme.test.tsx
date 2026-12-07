import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeSwitcher } from '../src/features/settings/ThemeSwitcher';
import { THEME_STORAGE_KEY, readStoredTheme, systemTheme } from '../src/theme/ThemeContext';
import { renderWithProviders } from './renderWithProviders';

type Listener = () => void;

// A matchMedia whose "prefers dark" answer can be changed while the page is open.
function mockColorScheme(initial: 'light' | 'dark') {
  let dark = initial === 'dark';
  const listeners = new Set<Listener>();
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation(() => ({
      get matches() {
        return dark;
      },
      addEventListener: (_: string, listener: Listener) => listeners.add(listener),
      removeEventListener: (_: string, listener: Listener) => listeners.delete(listener),
    })),
  );
  return {
    set(next: 'light' | 'dark') {
      dark = next === 'dark';
      act(() => listeners.forEach((listener) => listener()));
    },
    listenerCount: () => listeners.size,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
});

const render = () => renderWithProviders(<ThemeSwitcher />, { themeProvider: true });
const select = () => screen.getByLabelText('Motyw');

describe('readStoredTheme', () => {
  it('defaults to the system theme', () => {
    expect(readStoredTheme()).toBe('system');
  });

  it.each(['system', 'light', 'dark'])('reads %s', (mode) => {
    localStorage.setItem(THEME_STORAGE_KEY, mode);

    expect(readStoredTheme()).toBe(mode);
  });

  it.each(['', 'blue', 'DARK'])('ignores the invalid value %j', (value) => {
    localStorage.setItem(THEME_STORAGE_KEY, value);

    expect(readStoredTheme()).toBe('system');
  });

  it('falls back to the system theme when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(readStoredTheme()).toBe('system');
  });
});

describe('systemTheme', () => {
  it('follows the device', () => {
    mockColorScheme('dark');
    expect(systemTheme()).toBe('dark');

    mockColorScheme('light');
    expect(systemTheme()).toBe('light');
  });

  it('is light when the browser cannot tell', () => {
    vi.stubGlobal('matchMedia', undefined);

    expect(systemTheme()).toBe('light');
  });
});

describe('ThemeSwitcher', () => {
  it('offers system, light and dark, with system selected', () => {
    mockColorScheme('light');
    render();

    const options = screen.getAllByRole('option').map((option) => option.textContent);

    expect(options).toEqual(['Systemowy', 'Jasny', 'Ciemny']);
    expect(select()).toHaveValue('system');
  });

  it('applies the theme of the device while on "system"', () => {
    mockColorScheme('dark');
    render();

    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('follows a change of the device only on "system"', async () => {
    const device = mockColorScheme('light');
    render();
    expect(document.documentElement.dataset.theme).toBe('light');

    device.set('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    await userEvent.selectOptions(select(), 'light');
    device.set('dark');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('applies and remembers an explicit choice', async () => {
    mockColorScheme('light');
    render();

    await userEvent.selectOptions(select(), 'dark');

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('starts from the remembered choice, whatever the device says', () => {
    mockColorScheme('light');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    render();

    expect(select()).toHaveValue('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('stops listening to the device when it is removed', () => {
    const device = mockColorScheme('light');
    const { unmount } = render();
    expect(device.listenerCount()).toBe(1);

    unmount();

    expect(device.listenerCount()).toBe(0);
  });

  it('still works when the choice cannot be saved', async () => {
    mockColorScheme('light');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render();

    await userEvent.selectOptions(select(), 'dark');

    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('works in a browser without matchMedia', async () => {
    vi.stubGlobal('matchMedia', undefined);
    render();
    expect(document.documentElement.dataset.theme).toBe('light');

    await userEvent.selectOptions(select(), 'dark');

    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});

describe('theme-init.js (runs before the page is drawn)', () => {
  const script = readFileSync(resolve(process.cwd(), 'public/theme-init.js'), 'utf8');
  const run = () => new Function(script)();

  it('uses the same storage key as the app', () => {
    expect(script).toContain(THEME_STORAGE_KEY);
  });

  it('sets the stored theme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    run();
    expect(document.documentElement.dataset.theme).toBe('dark');
    localStorage.removeItem(THEME_STORAGE_KEY);
  });

  it('follows the device when the mode is system', () => {
    mockColorScheme('dark');
    run();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('falls back to light when nothing says otherwise', () => {
    mockColorScheme('light');
    run();
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
