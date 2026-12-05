import { DEFAULT_TIME_ZONE } from './timeZone';

// Weekday and month names follow the language of the page; Polish is the default.
const DEFAULT_LOCALE = 'pl-PL';

type Kind = 'day' | 'time' | 'dateTime';

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(kind: Kind, timeZone: string, locale: string): Intl.DateTimeFormat {
  const key = `${kind}|${timeZone}|${locale}`;
  let cached = formatterCache.get(key);
  if (!cached) {
    const dayParts = { weekday: 'short', day: 'numeric', month: 'short' } as const;
    cached = new Intl.DateTimeFormat(locale, {
      ...(kind !== 'time' && dayParts),
      ...(kind !== 'day' && { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
      timeZone,
    });
    formatterCache.set(key, cached);
  }
  return cached;
}

// `date` is a calendar date (YYYY-MM-DD), so it is formatted in UTC to avoid shifting the day.
export function formatDayLabel(date: string, locale = DEFAULT_LOCALE): string {
  return formatter('day', 'UTC', locale).format(new Date(`${date}T00:00:00Z`));
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function formatTime(value: string | number, timeZone = DEFAULT_TIME_ZONE): string {
  return formatter('time', timeZone, DEFAULT_LOCALE).format(new Date(value));
}

export function formatDateTime(
  value: string | number,
  timeZone = DEFAULT_TIME_ZONE,
  locale = DEFAULT_LOCALE,
): string {
  return formatter('dateTime', timeZone, locale).format(new Date(value));
}

const dateKey = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(value));

export function formatWindowRange(
  start: string,
  end: string,
  timeZone = DEFAULT_TIME_ZONE,
  locale = DEFAULT_LOCALE,
): string {
  if (dateKey(start, timeZone) === dateKey(end, timeZone)) {
    return `${formatDateTime(start, timeZone, locale)} – ${formatTime(end, timeZone)}`;
  }
  return `${formatDateTime(start, timeZone, locale)} – ${formatDateTime(end, timeZone, locale)}`;
}
