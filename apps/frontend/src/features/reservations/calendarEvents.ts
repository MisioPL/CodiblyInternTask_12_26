import type { CalendarEntry, Charger } from '../../api/types';
import { dateInZone, hourInZone, zonedToUtc } from '../../lib/timeZone';

const pad = (value: number) => String(value).padStart(2, '0');

// FullCalendar only knows "local" and "UTC" without a plugin, so it runs in UTC and is given the
// wall clock of the display zone as if it were UTC. These helpers convert both ways.

// The wall clock of `instant` in `timeZone`, written as a zone-less ISO string.
export function toWallClock(instant: string | Date, timeZone: string): string {
  return `${dateInZone(instant, timeZone)}T${pad(hourInZone(instant, timeZone))}:00:00`;
}

// A date FullCalendar reports (its UTC fields hold the display zone's wall clock) as a real instant.
export function fromWallClock(wall: Date, timeZone: string): Date {
  const day = wall.toISOString().slice(0, 10);
  const instant = zonedToUtc(day, wall.getUTCHours(), timeZone);
  // A wall hour that does not exist (clocks going forward) maps one hour later.
  return instant ?? zonedToUtc(day, wall.getUTCHours() + 1, timeZone) ?? wall;
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  classNames: string[];
  extendedProps: { reservationId?: string; mine: boolean };
}

export function toCalendarEvents(
  entries: CalendarEntry[],
  chargers: Charger[],
  timeZone: string,
): CalendarEvent[] {
  const codes = new Map(chargers.map((charger) => [charger.id, charger.code]));

  return entries.map((entry, index) => {
    const code = codes.get(entry.chargerId) ?? 'Ładowarka';
    return {
      id: entry.id ?? `other-${index}`,
      title: entry.mine ? `${code} (moja)` : `${code} (zajęta)`,
      start: toWallClock(entry.start, timeZone),
      end: toWallClock(entry.end, timeZone),
      classNames: [entry.mine ? 'booking booking--mine' : 'booking booking--other'],
      extendedProps: { reservationId: entry.id, mine: entry.mine },
    };
  });
}
