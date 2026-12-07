import { DEFAULT_TIME_ZONE } from './timeZone';

// Weekday names follow the language of the page; Polish is the default.
const DEFAULT_LOCALE = 'pl-PL';

type Kind = 'time' | 'weekday' | 'numericDate';

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(kind: Kind, timeZone: string, locale: string): Intl.DateTimeFormat {
  const key = `${kind}|${timeZone}|${locale}`;
  let cached = formatterCache.get(key);
  if (!cached) {
    const options: Intl.DateTimeFormatOptions =
      kind === 'time'
        ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
        : kind === 'weekday'
          ? { weekday: 'short' }
          : // The parts of this one are put together by hand, so the order is the same in every language.
            { day: '2-digit', month: '2-digit', year: '2-digit' };
    cached = new Intl.DateTimeFormat(kind === 'numericDate' ? 'en-GB' : locale, { ...options, timeZone });
    formatterCache.set(key, cached);
  }
  return cached;
}

// "05.12.26": day, month and two digits of the year, never the American order.
export function formatDate(value: string | number | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const parts = formatter('numericDate', timeZone, DEFAULT_LOCALE).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')}.${part('month')}.${part('year')}`;
}

// `date` is a calendar date (YYYY-MM-DD), so it is formatted in UTC to avoid shifting the day.
// "pt. 05.12.26": the weekday follows the language, the date does not.
export function formatDayLabel(date: string, locale = DEFAULT_LOCALE): string {
  const instant = new Date(`${date}T00:00:00Z`);
  return `${formatter('weekday', 'UTC', locale).format(instant)} ${formatDate(instant, 'UTC')}`;
}

// One decimal place, with the decimal separator of the language ("80,8" in Polish, "80.8" in English).
export function formatDecimal(value: number, locale = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

export function formatPercent(value: number, locale = DEFAULT_LOCALE): string {
  return `${formatDecimal(value, locale)}%`;
}

export function formatTime(value: string | number, timeZone = DEFAULT_TIME_ZONE): string {
  return formatter('time', timeZone, DEFAULT_LOCALE).format(new Date(value));
}

// "05.12.26, 14:00": the same in every language.
export function formatDateTime(value: string | number, timeZone = DEFAULT_TIME_ZONE): string {
  return `${formatDate(value, timeZone)}, ${formatTime(value, timeZone)}`;
}

const dateKey = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(value));

export function formatWindowRange(start: string, end: string, timeZone = DEFAULT_TIME_ZONE): string {
  if (dateKey(start, timeZone) === dateKey(end, timeZone)) {
    return `${formatDateTime(start, timeZone)} – ${formatTime(end, timeZone)}`;
  }
  return `${formatDateTime(start, timeZone)} – ${formatDateTime(end, timeZone)}`;
}
