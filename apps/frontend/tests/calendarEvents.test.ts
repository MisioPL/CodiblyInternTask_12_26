import { describe, expect, it } from 'vitest';
import type { CalendarEntry, Charger } from '../src/api/types';
import {
  fromWallClock,
  pastBackground,
  progressOf,
  toCalendarEvents,
  toWallClock,
  readEventProps,
} from '../src/features/reservations/calendarEvents';
import { translatorFor } from '../src/i18n/translate';

const LONDON = 'Europe/London';
const PL = translatorFor('pl');
const EN = translatorFor('en');

describe('toWallClock', () => {
  it('writes the zone clock as a zone-less ISO string', () => {
    expect(toWallClock('2026-12-07T10:00:00.000Z', LONDON)).toBe('2026-12-07T10:00:00');
    expect(toWallClock('2026-07-01T09:00:00.000Z', LONDON)).toBe('2026-07-01T10:00:00');
  });

  it('keeps the minutes of a half-hour start', () => {
    expect(toWallClock('2026-12-07T10:30:00.000Z', LONDON)).toBe('2026-12-07T10:30:00');
    expect(toWallClock('2026-07-01T09:30:00.000Z', LONDON)).toBe('2026-07-01T10:30:00');
  });

  it('works in a zone with a half-hour offset', () => {
    expect(toWallClock('2026-12-07T04:30:00.000Z', 'Asia/Kolkata')).toBe('2026-12-07T10:00:00');
    expect(toWallClock('2026-12-07T05:00:00.000Z', 'Asia/Kolkata')).toBe('2026-12-07T10:30:00');
  });

  it('rolls over midnight with the zone offset', () => {
    expect(toWallClock('2026-07-01T23:00:00.000Z', LONDON)).toBe('2026-07-02T00:00:00');
    expect(toWallClock('2026-12-04T23:00:00.000Z', 'Europe/Warsaw')).toBe('2026-12-05T00:00:00');
  });
});

describe('fromWallClock', () => {
  it('turns a UTC-marked wall clock into the real instant', () => {
    expect(fromWallClock(new Date('2026-12-07T00:00:00Z'), LONDON).toISOString()).toBe(
      '2026-12-07T00:00:00.000Z',
    );
    expect(fromWallClock(new Date('2026-07-01T00:00:00Z'), LONDON).toISOString()).toBe(
      '2026-06-30T23:00:00.000Z',
    );
  });

  it('keeps the minutes of a half-hour wall clock', () => {
    expect(fromWallClock(new Date('2026-12-07T10:30:00Z'), LONDON).toISOString()).toBe(
      '2026-12-07T10:30:00.000Z',
    );
    expect(fromWallClock(new Date('2026-07-01T10:30:00Z'), LONDON).toISOString()).toBe(
      '2026-07-01T09:30:00.000Z',
    );
  });

  it('inverts toWallClock on the half hour too', () => {
    const instant = '2026-07-01T09:30:00.000Z';
    const wall = new Date(`${toWallClock(instant, LONDON)}Z`);
    expect(fromWallClock(wall, LONDON).toISOString()).toBe(instant);
  });

  it('inverts toWallClock', () => {
    const instant = '2026-07-01T09:00:00.000Z';
    const wall = new Date(`${toWallClock(instant, LONDON)}Z`);
    expect(fromWallClock(wall, LONDON).toISOString()).toBe(instant);
  });

  it('moves a skipped wall hour to the next existing one', () => {
    // 01:00 does not exist in London on 2027-03-28.
    expect(fromWallClock(new Date('2027-03-28T01:00:00Z'), LONDON).toISOString()).toBe(
      '2027-03-28T01:00:00.000Z',
    );
  });
});

describe('toCalendarEvents', () => {
  const chargers: Charger[] = [
    { id: 'c1', code: 'EV-01', name: 'Jeden', location: 'Londyn', city: 'Londyn' },
  ];
  const entries: CalendarEntry[] = [
    {
      id: 'r1',
      chargerId: 'c1',
      start: '2026-12-07T10:00:00.000Z',
      end: '2026-12-07T12:00:00.000Z',
      mine: true,
    },
    { chargerId: 'c1', start: '2026-12-08T10:00:00.000Z', end: '2026-12-08T11:00:00.000Z', mine: false },
    { chargerId: 'unknown', start: '2026-12-09T10:00:00.000Z', end: '2026-12-09T11:00:00.000Z', mine: false },
  ];

  // Before all of the entries above.
  const BEFORE = new Date('2026-12-05T12:00:00Z');

  it('marks own entries and keeps their id', () => {
    const [mine] = toCalendarEvents(entries, chargers, LONDON, PL, BEFORE);

    expect(mine).toMatchObject({
      id: 'r1',
      title: 'EV-01 (moja)',
      start: '2026-12-07T10:00:00',
      end: '2026-12-07T12:00:00',
      classNames: ['booking booking--mine', 'booking--upcoming'],
      extendedProps: { reservationId: 'r1', mine: true },
    });
  });

  it('gives other entries a generated id and no reservation id', () => {
    const [, other] = toCalendarEvents(entries, chargers, LONDON, PL, BEFORE);

    expect(other).toMatchObject({
      id: 'other-1',
      title: 'EV-01 (zajęta)',
      classNames: ['booking booking--other', 'booking--upcoming'],
      extendedProps: { reservationId: undefined, mine: false },
    });
  });

  it('falls back to a generic title when the charger is not known yet', () => {
    expect(toCalendarEvents(entries, [], LONDON, PL)[1]!.title).toBe('Ładowarka (zajęta)');
    expect(toCalendarEvents(entries, chargers, LONDON, PL)[2]!.title).toBe('Ładowarka (zajęta)');
  });

  it('writes the titles in the language of the translator', () => {
    const [mine, other] = toCalendarEvents(entries, chargers, LONDON, EN, BEFORE);

    expect(mine!.title).toBe('EV-01 (mine)');
    expect(other!.title).toBe('EV-01 (taken)');
    expect(toCalendarEvents(entries, [], LONDON, EN)[1]!.title).toBe('Charger (taken)');
  });

  it('places a half-hour booking on the half hour', () => {
    const half: CalendarEntry = {
      id: 'r2',
      chargerId: 'c1',
      start: '2026-12-07T10:30:00.000Z',
      end: '2026-12-07T12:30:00.000Z',
      mine: true,
    };

    expect(toCalendarEvents([half], chargers, LONDON, PL)[0]).toMatchObject({
      start: '2026-12-07T10:30:00',
      end: '2026-12-07T12:30:00',
    });
  });

  it('returns nothing for no entries', () => {
    expect(toCalendarEvents([], chargers, LONDON, PL)).toEqual([]);
  });

  describe('what has happened and what is happening', () => {
    const classesAt = (now: string) =>
      toCalendarEvents(entries, chargers, LONDON, PL, new Date(now)).map((event) => event.classNames[1]);

    it('marks an entry that has not begun, one in progress and one that is over', () => {
      expect(classesAt('2026-12-07T09:59:00Z')).toEqual([
        'booking--upcoming',
        'booking--upcoming',
        'booking--upcoming',
      ]);
      expect(classesAt('2026-12-07T11:00:00Z')).toEqual([
        'booking--live',
        'booking--upcoming',
        'booking--upcoming',
      ]);
      expect(classesAt('2026-12-08T12:00:00Z')).toEqual([
        'booking--over',
        'booking--over',
        'booking--upcoming',
      ]);
    });
  });
});

describe('progressOf', () => {
  const start = '2026-12-07T10:00:00.000Z';
  const end = '2026-12-07T12:00:00.000Z';

  it('is upcoming before the start', () => {
    expect(progressOf(start, end, new Date('2026-12-07T09:59:59Z'))).toBe('upcoming');
  });

  it('is live from the start up to the end', () => {
    expect(progressOf(start, end, new Date('2026-12-07T10:00:00Z'))).toBe('live');
    expect(progressOf(start, end, new Date('2026-12-07T11:59:59Z'))).toBe('live');
  });

  it('is over from the moment of the end', () => {
    expect(progressOf(start, end, new Date('2026-12-07T12:00:00Z'))).toBe('over');
    expect(progressOf(start, end, new Date('2026-12-08T00:00:00Z'))).toBe('over');
  });
});

describe('pastBackground', () => {
  it('covers the time from the first day of the app to now, on the clock of the zone', () => {
    const event = pastBackground(new Date('2026-12-05T12:00:00Z'), LONDON);

    expect(event).toMatchObject({
      start: '2026-11-30T00:00:00',
      end: '2026-12-05T12:00:00',
      display: 'background',
      classNames: ['calendar-past'],
    });
  });

  it('follows the zone', () => {
    expect(pastBackground(new Date('2026-12-05T12:00:00Z'), 'Europe/Warsaw').end).toBe('2026-12-05T13:00:00');
  });
});

describe('readEventProps', () => {
  it('reads what an event of the calendar carries', () => {
    expect(readEventProps({ reservationId: 'r1', mine: true })).toEqual({ reservationId: 'r1', mine: true });
    expect(readEventProps({ mine: false })).toEqual({ mine: false });
  });

  it('gives null for properties that are not ours, instead of guessing', () => {
    expect(readEventProps({})).toBeNull();
    expect(readEventProps({ mine: 'yes' })).toBeNull();
    expect(readEventProps(undefined)).toBeNull();
  });
});
