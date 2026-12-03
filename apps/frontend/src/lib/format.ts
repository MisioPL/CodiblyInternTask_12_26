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
