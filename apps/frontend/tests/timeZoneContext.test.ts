import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TIME_ZONE_STORAGE_KEY,
  browserTimeZone,
  readStoredMode,
  zoneForMode,
} from '../src/lib/timeZoneContext';

afterEach(() => {
  vi.restoreAllMocks();
});

const pretendBrowserZone = (timeZone: string) =>
  vi
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);

describe('zoneForMode', () => {
  it('maps the modes to zones', () => {
    pretendBrowserZone('Asia/Tokyo');

    expect(zoneForMode('london')).toBe('Europe/London');
    expect(zoneForMode('utc')).toBe('UTC');
    expect(zoneForMode('browser')).toBe('Asia/Tokyo');
  });
});

describe('browserTimeZone', () => {
  it('falls back to London when the browser does not report a zone', () => {
    pretendBrowserZone('');

    expect(browserTimeZone()).toBe('Europe/London');
  });
});

describe('readStoredMode', () => {
  it('defaults to London when nothing is stored', () => {
    expect(readStoredMode()).toBe('london');
  });

  it.each(['london', 'browser', 'utc'] as const)('reads the stored mode %s', (mode) => {
    localStorage.setItem(TIME_ZONE_STORAGE_KEY, mode);

    expect(readStoredMode()).toBe(mode);
  });

  it.each(['', 'Europe/Warsaw', 'UTC ', 'null', '{}'])('ignores the invalid value %j', (value) => {
    localStorage.setItem(TIME_ZONE_STORAGE_KEY, value);

    expect(readStoredMode()).toBe('london');
  });

  it('falls back to London when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(readStoredMode()).toBe('london');
  });
});
