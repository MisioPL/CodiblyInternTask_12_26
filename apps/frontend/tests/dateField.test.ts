import { describe, expect, it } from 'vitest';
import { displayDate, isWithin, maskDate, parseDate } from '../src/lib/dateField';

describe('displayDate', () => {
  it('writes a calendar date as dd.mm.rr', () => {
    expect(displayDate('2026-12-05')).toBe('05.12.26');
    expect(displayDate('2027-01-09')).toBe('09.01.27');
  });

  it('shows nothing for an empty value', () => {
    expect(displayDate('')).toBe('');
  });
});

describe('maskDate', () => {
  it('puts the dots in while only digits are typed', () => {
    expect(maskDate('0')).toBe('0');
    expect(maskDate('05')).toBe('05');
    expect(maskDate('051')).toBe('05.1');
    expect(maskDate('0512')).toBe('05.12');
    expect(maskDate('05122')).toBe('05.12.2');
    expect(maskDate('051226')).toBe('05.12.26');
    expect(maskDate('05122026')).toBe('05.12.2026');
  });

  it('keeps the dots that were typed and drops everything else', () => {
    expect(maskDate('05.12.26')).toBe('05.12.26');
    expect(maskDate('05/12/26')).toBe('05.12.26');
    expect(maskDate('ab05cd')).toBe('05');
  });

  it('allows at most eight digits', () => {
    expect(maskDate('0512202699')).toBe('05.12.2026');
  });
});

describe('parseDate', () => {
  it('reads dd.mm.rr as a date in the 2000s', () => {
    expect(parseDate('05.12.26')).toBe('2026-12-05');
    expect(parseDate('01.01.99')).toBe('2099-01-01');
  });

  it('reads dd.mm.rrrr too', () => {
    expect(parseDate('05.12.2026')).toBe('2026-12-05');
  });

  it('reads day first: 03.04 is the 3rd of April', () => {
    expect(parseDate('03.04.26')).toBe('2026-04-03');
  });

  it('refuses dates that do not exist', () => {
    expect(parseDate('31.02.26')).toBeNull();
    expect(parseDate('00.12.26')).toBeNull();
    expect(parseDate('05.13.26')).toBeNull();
    expect(parseDate('29.02.27')).toBeNull();
  });

  it('accepts the 29th of February in a leap year', () => {
    expect(parseDate('29.02.28')).toBe('2028-02-29');
  });

  it('refuses text that is not complete', () => {
    expect(parseDate('')).toBeNull();
    expect(parseDate('05.12')).toBeNull();
    expect(parseDate('05.12.2')).toBeNull();
    expect(parseDate('05.12.202')).toBeNull();
    expect(parseDate('2026-12-05')).toBeNull();
  });
});

describe('isWithin', () => {
  it('includes both ends', () => {
    expect(isWithin('2026-07-01', '2026-07-01', '2026-08-01')).toBe(true);
    expect(isWithin('2026-08-01', '2026-07-01', '2026-08-01')).toBe(true);
  });

  it('is false outside', () => {
    expect(isWithin('2026-06-30', '2026-07-01', '2026-08-01')).toBe(false);
    expect(isWithin('2026-08-02', '2026-07-01', '2026-08-01')).toBe(false);
  });

  it('has no limit where none is given', () => {
    expect(isWithin('1999-01-01')).toBe(true);
    expect(isWithin('2026-07-01', '2026-07-01')).toBe(true);
    expect(isWithin('2026-07-01', undefined, '2026-06-30')).toBe(false);
  });
});
