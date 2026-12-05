import { useMemo, useState, type ReactNode } from 'react';
import {
  TIME_ZONE_STORAGE_KEY,
  TimeZoneContext,
  readStoredMode,
  zoneForMode,
  type TimeZoneMode,
} from './timeZoneContext';

export function TimeZoneProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<TimeZoneMode>(readStoredMode);

  const value = useMemo(() => {
    const setMode = (next: TimeZoneMode) => {
      setModeState(next);
      try {
        localStorage.setItem(TIME_ZONE_STORAGE_KEY, next);
      } catch {
        // The choice then only lasts until the page is closed.
      }
    };
    return { mode, timeZone: zoneForMode(mode), setMode };
  }, [mode]);

  return <TimeZoneContext.Provider value={value}>{children}</TimeZoneContext.Provider>;
}
