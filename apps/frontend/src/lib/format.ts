import { DEFAULT_TIME_ZONE } from './timeZone';

const dayFormat = new Intl.DateTimeFormat('pl-PL', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

// `date` is a calendar date (YYYY-MM-DD), so it is formatted in UTC to avoid shifting the day.
export function formatDayLabel(date: string): string {
  return dayFormat.format(new Date(`${date}T00:00:00Z`));
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(kind: 'time' | 'dateTime', timeZone: string): Intl.DateTimeFormat {
  const key = `${kind}|${timeZone}`;
  let cached = formatterCache.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat('pl-PL', {
      ...(kind === 'dateTime' && { weekday: 'short', day: 'numeric', month: 'short' }),
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    });
    formatterCache.set(key, cached);
  }
  return cached;
}

export function formatTime(value: string | number, timeZone = DEFAULT_TIME_ZONE): string {
  return formatter('time', timeZone).format(new Date(value));
}

export function formatDateTime(value: string | number, timeZone = DEFAULT_TIME_ZONE): string {
  return formatter('dateTime', timeZone).format(new Date(value));
}

const dateKey = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(value));

export function formatWindowRange(start: string, end: string, timeZone = DEFAULT_TIME_ZONE): string {
  if (dateKey(start, timeZone) === dateKey(end, timeZone)) {
    return `${formatDateTime(start, timeZone)} – ${formatTime(end, timeZone)}`;
  }
  return `${formatDateTime(start, timeZone)} – ${formatDateTime(end, timeZone)}`;
}
