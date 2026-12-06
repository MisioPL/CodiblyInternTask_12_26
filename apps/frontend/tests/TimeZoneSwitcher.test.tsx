import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChargingWindowResult } from '../src/api/types';
import { WindowResult } from '../src/features/charging-window/WindowResult';
import { TimeZoneSwitcher } from '../src/features/settings/TimeZoneSwitcher';
import { TIME_ZONE_STORAGE_KEY, useTimeZone } from '../src/lib/timeZoneContext';
import { makeWindowResult } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

// Summer, so that London (UTC+1) and UTC differ.
const SUMMER_WINDOW: ChargingWindowResult = makeWindowResult({
  start: '2026-07-01T09:00:00.000Z',
  end: '2026-07-01T12:00:00.000Z',
});

function Page() {
  const { timeZone } = useTimeZone();
  return (
    <>
      <TimeZoneSwitcher />
      <p data-testid="zone">{timeZone}</p>
      <WindowResult result={SUMMER_WINDOW} />
    </>
  );
}

const selector = () => screen.getByRole('combobox', { name: 'Strefa czasowa' });
const range = () => screen.getByText(/01\.07\.26/, { selector: '.window-result__range' });

describe('TimeZoneSwitcher', () => {
  it('offers London, the browser zone and UTC, with London selected', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-05T12:00:00Z') });
    renderWithProviders(<TimeZoneSwitcher />, { timeZoneProvider: true });

    const options = within(selector())
      .getAllByRole('option')
      .map((option) => option.textContent);

    expect(options).toHaveLength(3);
    expect(options[0]).toBe('Londyn (Europe/London, UTC+0)');
    expect(options[1]).toMatch(/^Twoja strefa \(.+, UTC[+-]\d+(:\d\d)?\)$/);
    expect(options[2]).toBe('UTC+0');
    expect(selector()).toHaveValue('london');
  });

  it('names the zone of the browser', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      timeZone: 'Asia/Tokyo',
    } as Intl.ResolvedDateTimeFormatOptions);

    renderWithProviders(<TimeZoneSwitcher />, { timeZoneProvider: true });

    expect(screen.getByRole('option', { name: 'Twoja strefa (Asia/Tokyo, UTC+9)' })).toBeInTheDocument();
  });

  it('shows the offset London has in summer, when the clocks are an hour ahead', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-01T12:00:00Z') });
    renderWithProviders(<TimeZoneSwitcher />, { timeZoneProvider: true });

    expect(screen.getByRole('option', { name: 'Londyn (Europe/London, UTC+1)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'UTC+0' })).toBeInTheDocument();
  });

  it('writes the offset in English too', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-01T12:00:00Z') });
    localStorage.setItem('ev-charging-language', 'en');
    renderWithProviders(<TimeZoneSwitcher />, { timeZoneProvider: true, i18nProvider: true });

    expect(screen.getByRole('option', { name: 'London (Europe/London, UTC+1)' })).toBeInTheDocument();
  });

  it('shows the times of the chosen zone', async () => {
    renderWithProviders(<Page />, { timeZoneProvider: true });
    expect(range()).toHaveTextContent('10:00 – 13:00');

    await userEvent.selectOptions(selector(), 'utc');
    expect(screen.getByTestId('zone')).toHaveTextContent('UTC');
    expect(range()).toHaveTextContent('09:00 – 12:00');

    await userEvent.selectOptions(selector(), 'london');
    expect(range()).toHaveTextContent('10:00 – 13:00');
  });

  it('uses the zone of the browser', async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      timeZone: 'Asia/Kolkata',
    } as Intl.ResolvedDateTimeFormatOptions);
    renderWithProviders(<Page />, { timeZoneProvider: true });

    await userEvent.selectOptions(selector(), 'browser');

    expect(screen.getByTestId('zone')).toHaveTextContent('Asia/Kolkata');
    expect(range()).toHaveTextContent('14:30 – 17:30');
  });

  it('remembers the choice', async () => {
    renderWithProviders(<Page />, { timeZoneProvider: true });

    await userEvent.selectOptions(selector(), 'utc');

    expect(localStorage.getItem(TIME_ZONE_STORAGE_KEY)).toBe('utc');
  });

  it('starts from the remembered choice', () => {
    localStorage.setItem(TIME_ZONE_STORAGE_KEY, 'utc');

    renderWithProviders(<Page />, { timeZoneProvider: true });

    expect(selector()).toHaveValue('utc');
    expect(range()).toHaveTextContent('09:00 – 12:00');
  });

  it('starts from London when the remembered value is invalid', () => {
    localStorage.setItem(TIME_ZONE_STORAGE_KEY, 'Mars/Olympus');

    renderWithProviders(<Page />, { timeZoneProvider: true });

    expect(selector()).toHaveValue('london');
    expect(range()).toHaveTextContent('10:00 – 13:00');
  });

  it('still works when the choice cannot be saved', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderWithProviders(<Page />, { timeZoneProvider: true });

    await userEvent.selectOptions(selector(), 'utc');

    expect(range()).toHaveTextContent('09:00 – 12:00');
  });

  it('stays on UK time without a provider', () => {
    renderWithProviders(<WindowResult result={SUMMER_WINDOW} />);

    expect(range()).toHaveTextContent('10:00 – 13:00');
  });
});
