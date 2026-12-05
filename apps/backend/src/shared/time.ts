export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export type UkDate = string & { readonly __brand: 'UkDate' };

const TIME_ZONE = 'Europe/London';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const partsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

export function ukDateOf(instant: Date): UkDate {
  return dateFormat.format(instant) as UkDate;
}

export function addUkDays(date: UkDate, days: number): UkDate {
  const [year, month, day] = parseDate(date);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10) as UkDate;
}

// UTC instant at which the given UK calendar day begins (handles BST/GMT).
export function ukDayStart(date: UkDate): Date {
  const [year, month, day] = parseDate(date);
  const guess = Date.UTC(year, month - 1, day);
  const first = guess - londonOffsetMs(new Date(guess));
  return new Date(guess - londonOffsetMs(new Date(first)));
}

function londonOffsetMs(instant: Date): number {
  const parts = Object.fromEntries(
    partsFormat.formatToParts(instant).map((part) => [part.type, Number(part.value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
  const localAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return localAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

function parseDate(date: UkDate): [number, number, number] {
  const [year, month, day] = date.split('-').map(Number);
  return [year as number, month as number, day as number];
}
