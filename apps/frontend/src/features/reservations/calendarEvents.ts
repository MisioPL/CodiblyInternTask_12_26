import { z } from 'zod';
import type { CalendarEntry, Charger } from '../../api/types';
import type { Translate } from '../../i18n/translate';
import { dateInZone, minuteOfDayInZone, zonedToUtc } from '../../lib/timeZone';
import { EARLIEST_VIEW_DATE } from './viewRange';

const pad = (value: number) => String(value).padStart(2, '0');

// FullCalendar only knows "local" and "UTC" without a plugin, so it runs in UTC and is given the
// wall clock of the display zone as if it were UTC. These helpers convert both ways.

// The wall clock of `instant` in `timeZone`, written as a zone-less ISO string.
export function toWallClock(instant: string | Date, timeZone: string): string {
  const minutes = minuteOfDayInZone(instant, timeZone);
  return `${dateInZone(instant, timeZone)}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`;
}

// A date FullCalendar reports (its UTC fields hold the display zone's wall clock) as a real instant.
export function fromWallClock(wall: Date, timeZone: string): Date {
  const day = wall.toISOString().slice(0, 10);
  const hour = wall.getUTCHours();
  const minute = wall.getUTCMinutes();
  const instant = zonedToUtc(day, hour, timeZone, minute);
  // A wall time that does not exist (clocks going forward) maps one hour later.
  return instant ?? zonedToUtc(day, hour + 1, timeZone, minute) ?? wall;
}

// What an event carries for the click handler: whose it is and, if it is mine, which reservation.
const eventPropsSchema = z.object({ reservationId: z.string().optional(), mine: z.boolean() });
export type EventProps = z.infer<typeof eventPropsSchema>;

// The properties FullCalendar hands back with a clicked event, or null if they are not ours.
export function readEventProps(props: unknown): EventProps | null {
  const parsed = eventPropsSchema.safeParse(props);
  return parsed.success ? parsed.data : null;
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  classNames: string[];
  extendedProps: EventProps;
}

// What a reservation is at `now`: not begun, in progress (charging), or over.
export type Progress = 'upcoming' | 'live' | 'over';

export function progressOf(start: string, end: string, now: Date): Progress {
  if (Date.parse(end) <= now.getTime()) return 'over';
  return Date.parse(start) <= now.getTime() ? 'live' : 'upcoming';
}

export interface BackgroundEvent {
  id: string;
  start: string;
  end: string;
  display: 'background';
  classNames: string[];
}

// Everything before "now" is drawn in another colour behind the reservations.
export function pastBackground(now: Date, timeZone: string): BackgroundEvent {
  return {
    id: 'past',
    start: `${EARLIEST_VIEW_DATE}T00:00:00`,
    end: toWallClock(now, timeZone),
    display: 'background',
    classNames: ['calendar-past'],
  };
}

export function toCalendarEvents(
  entries: CalendarEntry[],
  chargers: Charger[],
  timeZone: string,
  t: Translate,
  now: Date = new Date(),
): CalendarEvent[] {
  const codes = new Map(chargers.map((charger) => [charger.id, charger.code]));

  return entries.map((entry, index) => {
    const code = codes.get(entry.chargerId) ?? t('calendar.unknownCharger');
    return {
      id: entry.id ?? `other-${index}`,
      title: t(entry.mine ? 'calendar.eventMine' : 'calendar.eventTaken', { code }),
      start: toWallClock(entry.start, timeZone),
      end: toWallClock(entry.end, timeZone),
      classNames: [
        entry.mine ? 'booking booking--mine' : 'booking booking--other',
        `booking--${progressOf(entry.start, entry.end, now)}`,
      ],
      extendedProps: { reservationId: entry.id, mine: entry.mine },
    };
  });
}
