export const DEFAULT_TIME_ZONE = 'Europe/London';

import { HOUR_MS, MINUTE_MS } from './time';

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
}

// Offset of the zone from UTC at the given instant, in milliseconds (positive east of UTC).
function offsetMs(instantMs: number, timeZone: string): number {
  const parts = partsFormatter(timeZone).formatToParts(new Date(instantMs));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const wallAsUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour') % 24,
    value('minute'),
    value('second'),
  );
  return wallAsUtc - Math.floor(instantMs / 1000) * 1000;
}

// Offset of a zone from UTC at an instant as "+1", "+0", "-5" or "+5:30" (summer time counts).
export function formatUtcOffset(timeZone: string, at: Date = new Date()): string {
  const minutes = Math.round(offsetMs(at.getTime(), timeZone) / MINUTE_MS);
  const sign = minutes < 0 ? '-' : '+';
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  return `${sign}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
}

// The instant at which the wall clock in `timeZone` shows `date` (YYYY-MM-DD) at `hour`:`minute`.
// Returns null for an hour that does not exist, such as the one skipped when clocks go forward.
export function zonedToUtc(
  date: string,
  hour: number,
  timeZone: string,
  minute = 0,
): Date | null {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return null;

  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const guess = wall - offsetMs(wall, timeZone);
  const result = wall - offsetMs(guess, timeZone);

  if (result + offsetMs(result, timeZone) !== wall) return null;
  return new Date(result);
}

// Calendar date (YYYY-MM-DD) of an instant in the given zone.
export function dateInZone(instant: Date | string | number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(instant));
}

// Hour of the day (0-23) of an instant in the given zone.
export function hourInZone(instant: Date | string | number, timeZone: string): number {
  const parts = partsFormatter(timeZone).formatToParts(new Date(instant));
  return Number(parts.find((part) => part.type === 'hour')?.value) % 24;
}

// Minutes since midnight (0-1439) of an instant in the given zone.
export function minuteOfDayInZone(instant: Date | string | number, timeZone: string): number {
  const parts = partsFormatter(timeZone).formatToParts(new Date(instant));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return (value('hour') % 24) * 60 + value('minute');
}

export function addHours(instant: Date, hours: number): Date {
  return new Date(instant.getTime() + hours * HOUR_MS);
}
