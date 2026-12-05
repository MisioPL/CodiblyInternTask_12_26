import { describe, expect, it } from 'vitest';
import { SESSION_DAYS, createSessionToken, readSessionToken } from '../../src/modules/accounts/session.js';

const SECRET = 'a-secret-that-is-long-enough-for-the-tests-0123';
const USER = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-05T10:00:00Z');
const DAY = 24 * 60 * 60_000;

describe('session tokens', () => {
  it('give back the owner they were made for', () => {
    expect(readSessionToken(createSessionToken(USER, SECRET, NOW), SECRET, NOW)).toBe(USER);
  });

  it('hold for the whole of the session and not a moment longer', () => {
    const token = createSessionToken(USER, SECRET, NOW);
    const last = new Date(NOW.getTime() + SESSION_DAYS * DAY - 1);
    const over = new Date(NOW.getTime() + SESSION_DAYS * DAY);

    expect(readSessionToken(token, SECRET, last)).toBe(USER);
    expect(readSessionToken(token, SECRET, over)).toBeNull();
  });

  it('are refused when signed with another secret', () => {
    const token = createSessionToken(USER, 'another-secret-another-secret-another-secret', NOW);

    expect(readSessionToken(token, SECRET, NOW)).toBeNull();
  });

  it('are refused when the owner inside is swapped', () => {
    const [, signature] = createSessionToken(USER, SECRET, NOW).split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ u: '22222222-2222-4222-8222-222222222222', e: NOW.getTime() + DAY }),
    ).toString('base64url');

    expect(readSessionToken(`${forgedPayload}.${signature}`, SECRET, NOW)).toBeNull();
  });

  it.each(['', 'abc', 'a.b.c', '.', 'a.', '.b'])('are refused when damaged: "%s"', (token) => {
    expect(readSessionToken(token, SECRET, NOW)).toBeNull();
  });
});
