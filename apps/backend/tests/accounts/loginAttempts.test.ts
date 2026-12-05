import { describe, expect, it } from 'vitest';
import { LoginAttempts } from '../../src/modules/accounts/loginAttempts.js';

function clock(start = '2026-12-05T12:00:00Z') {
  let time = new Date(start).getTime();
  return { now: () => new Date(time), advance: (ms: number) => (time += ms) };
}
const MINUTE = 60_000;

describe('LoginAttempts', () => {
  it('lets a login through until the eighth wrong password', () => {
    const attempts = new LoginAttempts(clock().now);

    for (let i = 0; i < 7; i++) attempts.fail('jan');
    expect(attempts.isLocked('jan')).toBe(false);

    attempts.fail('jan');
    expect(attempts.isLocked('jan')).toBe(true);
  });

  it('counts each login on its own', () => {
    const attempts = new LoginAttempts(clock().now);

    for (let i = 0; i < 8; i++) attempts.fail('jan');

    expect(attempts.isLocked('jan')).toBe(true);
    expect(attempts.isLocked('anna')).toBe(false);
  });

  it('opens again an hour after the first wrong password', () => {
    const time = clock();
    const attempts = new LoginAttempts(time.now);
    attempts.fail('jan');
    time.advance(30 * MINUTE);
    for (let i = 0; i < 7; i++) attempts.fail('jan');

    time.advance(30 * MINUTE - 1);
    expect(attempts.isLocked('jan')).toBe(true);

    time.advance(1);
    expect(attempts.isLocked('jan')).toBe(false);
  });

  it('starts counting from zero after the hour', () => {
    const time = clock();
    const attempts = new LoginAttempts(time.now);
    for (let i = 0; i < 8; i++) attempts.fail('jan');
    time.advance(60 * MINUTE);

    for (let i = 0; i < 7; i++) attempts.fail('jan');

    expect(attempts.isLocked('jan')).toBe(false);
  });

  it('forgets the wrong passwords once the right one is given', () => {
    const attempts = new LoginAttempts(clock().now);
    for (let i = 0; i < 7; i++) attempts.fail('jan');

    attempts.clear('jan');
    attempts.fail('jan');

    expect(attempts.isLocked('jan')).toBe(false);
  });

  it('does not keep logins whose hour is over', () => {
    const time = clock();
    const attempts = new LoginAttempts(time.now);
    for (let i = 0; i < 1000; i++) attempts.fail(`login${i}`);
    time.advance(60 * MINUTE);

    attempts.fail('fresh');

    expect(attempts.isLocked('login0')).toBe(false);
    expect((attempts as unknown as { failures: Map<string, unknown> }).failures.size).toBe(1);
  });
});
