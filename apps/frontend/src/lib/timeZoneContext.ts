import { createContext, useContext } from 'react';
import { DEFAULT_TIME_ZONE } from './timeZone';

// Which clock the times on the page are shown in.
export type TimeZoneMode = 'london' | 'browser' | 'utc';

export const TIME_ZONE_MODES: readonly TimeZoneMode[] = ['london', 'browser', 'utc'];

export const TIME_ZONE_STORAGE_KEY = 'ev-charging-time-zone';

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIME_ZONE;
}

export function zoneForMode(mode: TimeZoneMode): string {
  if (mode === 'utc') return 'UTC';
  if (mode === 'browser') return browserTimeZone();
  return DEFAULT_TIME_ZONE;
}

export function readStoredMode(): TimeZoneMode {
  try {
    const stored = localStorage.getItem(TIME_ZONE_STORAGE_KEY);
    return TIME_ZONE_MODES.find((mode) => mode === stored) ?? 'london';
  } catch {
    return 'london';
  }
}

export interface TimeZoneState {
  mode: TimeZoneMode;
  // IANA name of the zone that is in use.
  timeZone: string;
  setMode: (mode: TimeZoneMode) => void;
}

// Without a provider everything stays on UK time, which is also the default of the app.
export const TimeZoneContext = createContext<TimeZoneState>({
  mode: 'london',
  timeZone: DEFAULT_TIME_ZONE,
  setMode: () => undefined,
});

export const useTimeZone = () => useContext(TimeZoneContext);
