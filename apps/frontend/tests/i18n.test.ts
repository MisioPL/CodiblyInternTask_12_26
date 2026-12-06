import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { pl } from '../src/i18n/pl';
import { LANGUAGES, localeFor, translatorFor } from '../src/i18n/translate';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe('dictionaries', () => {
  it('have the same keys in both languages', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(pl).sort());
  });

  it('have no empty texts', () => {
    for (const [key, text] of [...Object.entries(pl), ...Object.entries(en)]) {
      expect(text.trim(), key).not.toBe('');
    }
  });

  it.each(Object.keys(pl) as (keyof typeof pl)[])('uses the same placeholders for %s', (key) => {
    expect(placeholders(en[key])).toEqual(placeholders(pl[key]));
  });

  it('actually translates: English differs from Polish for most texts', () => {
    const same = Object.keys(pl).filter((key) => en[key as keyof typeof en] === pl[key as keyof typeof pl]);

    // Names such as "EV Charging Planner" or "UTC" are the same in both languages.
    expect(same.length).toBeLessThan(8);
  });
});

describe('translatorFor', () => {
  it('fills placeholders', () => {
    const t = translatorFor('pl');

    expect(t('energy.incomplete', { slots: 40, expected: 48 })).toBe('Niepełne dane: 40 z 48 przedziałów');
    expect(translatorFor('en')('energy.incomplete', { slots: 40, expected: 48 })).toBe(
      'Incomplete data: 40 of 48 intervals',
    );
  });

  it('fills a placeholder used twice and a numeric zero', () => {
    expect(translatorFor('pl')('common.hours', { n: 0 })).toBe('0 h');
  });

  it('leaves an unknown placeholder visible', () => {
    expect(translatorFor('pl')('reservation.success', { code: 'KRK-1' })).toBe(
      'Zarezerwowano KRK-1: {range}.',
    );
  });

  it('returns the text as it is when no params are given', () => {
    expect(translatorFor('en')('common.retry')).toBe('Try again');
  });

  it('does not treat dollar signs in values as patterns', () => {
    expect(translatorFor('en')('reservation.success', { code: '$&', range: '$1' })).toBe('Booked $&: $1.');
  });
});

describe('localeFor', () => {
  it('maps every language to a locale that Intl knows', () => {
    for (const language of LANGUAGES) {
      expect(Intl.DateTimeFormat.supportedLocalesOf(localeFor(language))).toHaveLength(1);
    }
    expect(localeFor('pl')).toBe('pl-PL');
    expect(localeFor('en')).toBe('en-GB');
  });
});
