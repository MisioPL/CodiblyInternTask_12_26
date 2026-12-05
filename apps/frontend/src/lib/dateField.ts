// "2026-12-05" -> "05.12.26"
export function displayDate(iso: string): string {
  return iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}` : '';
}

// Keeps what is typed to digits and puts the dots in: "0512" -> "05.12", "051226" -> "05.12.26".
export function maskDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean);
  // A dot appears with the third and the fifth digit, so that deleting back over it works.
  return parts.join('.');
}

// "05.12.26" or "05.12.2026" -> "2026-12-05"; null when it is not a real calendar date.
// Two digits of the year mean 20xx.
export function parseDate(text: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/.exec(text);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = match[3]!.length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

export function isWithin(iso: string, min?: string, max?: string): boolean {
  return (min === undefined || iso >= min) && (max === undefined || iso <= max);
}
