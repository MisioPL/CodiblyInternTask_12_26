import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageSwitcher } from '../src/features/settings/LanguageSwitcher';
import { TimeZoneSwitcher } from '../src/features/settings/TimeZoneSwitcher';
import { LANGUAGE_STORAGE_KEY } from '../src/i18n/I18nContext';
import { ThemeSwitcher } from '../src/features/settings/ThemeSwitcher';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.lang = '';
});

function Settings() {
  return (
    <>
      <LanguageSwitcher />
      <ThemeSwitcher />
      <TimeZoneSwitcher />
    </>
  );
}

const render = () =>
  renderWithProviders(<Settings />, { i18nProvider: true, themeProvider: true, timeZoneProvider: true });

describe('language switching', () => {
  it('starts in Polish', () => {
    render();

    expect(screen.getByLabelText('Język')).toHaveValue('pl');
    expect(screen.getByLabelText('Strefa czasowa')).toBeInTheDocument();
  });

  it('switches every label to English', async () => {
    render();

    await userEvent.selectOptions(screen.getByLabelText('Język'), 'en');

    expect(screen.getByLabelText('Language')).toHaveValue('en');
    expect(screen.getByLabelText('Theme')).toBeInTheDocument();
    expect(screen.getByLabelText('Time zone')).toBeInTheDocument();
    // The offset depends on the date (summer time), so only its shape is checked here.
    expect(
      screen.getByRole('option', { name: /^London \(Europe\/London, UTC[+-]\d\)$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Dark' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Strefa czasowa')).not.toBeInTheDocument();
  });

  it('keeps the chosen time zone when the language changes', async () => {
    render();
    await userEvent.selectOptions(screen.getByLabelText('Strefa czasowa'), 'utc');

    await userEvent.selectOptions(screen.getByLabelText('Język'), 'en');

    expect(screen.getByLabelText('Time zone')).toHaveValue('utc');
  });

  it('sets the language of the document', async () => {
    render();
    expect(document.documentElement.lang).toBe('pl');

    await userEvent.selectOptions(screen.getByLabelText('Język'), 'en');

    expect(document.documentElement.lang).toBe('en');
  });

  it('remembers the choice', async () => {
    render();

    await userEvent.selectOptions(screen.getByLabelText('Język'), 'en');

    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });

  it('starts from the remembered language', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');

    render();

    expect(screen.getByLabelText('Language')).toHaveValue('en');
  });

  it.each(['de', '', 'EN', 'null'])('starts in Polish when the remembered value is %j', (value) => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, value);

    render();

    expect(screen.getByLabelText('Język')).toHaveValue('pl');
  });

  it('still switches when the choice cannot be saved', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render();

    await userEvent.selectOptions(screen.getByLabelText('Język'), 'en');

    expect(screen.getByLabelText('Language')).toHaveValue('en');
  });

  it('stays Polish without a provider', () => {
    renderWithProviders(<LanguageSwitcher />);

    expect(screen.getByLabelText('Język')).toBeInTheDocument();
  });
});
