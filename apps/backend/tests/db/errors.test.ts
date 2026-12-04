import { describe, expect, it } from 'vitest';
import {
  isCheckViolation,
  isForeignKeyViolation,
  isSlotTaken,
  postgresCodeOf,
} from '../../src/db/errors.js';

// Shape of a Prisma error that wraps a Postgres driver error.
const prismaError = (originalCode: string) => ({
  code: 'P2039',
  meta: { driverAdapterError: { cause: { originalCode } } },
});

describe('postgresCodeOf', () => {
  it('reads the SQLSTATE from a Prisma driver error', () => {
    expect(postgresCodeOf(prismaError('23P01'))).toBe('23P01');
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'boom'],
    ['a plain Error', new Error('boom')],
    ['an error without meta', { code: 'P2039' }],
    ['an error with empty meta', { code: 'P2039', meta: {} }],
    ['an error with a broken cause', { meta: { driverAdapterError: { cause: null } } }],
    ['a non-string code', { meta: { driverAdapterError: { cause: { originalCode: 23505 } } } }],
  ])('returns undefined for %s', (_name, error) => {
    expect(postgresCodeOf(error)).toBeUndefined();
  });
});

describe('error classification', () => {
  it('recognizes an exclusion violation as a taken slot only', () => {
    const error = prismaError('23P01');

    expect(isSlotTaken(error)).toBe(true);
    expect(isCheckViolation(error)).toBe(false);
    expect(isForeignKeyViolation(error)).toBe(false);
  });

  it('recognizes a check violation only', () => {
    const error = prismaError('23514');

    expect(isCheckViolation(error)).toBe(true);
    expect(isSlotTaken(error)).toBe(false);
  });

  it('recognizes a foreign key violation only', () => {
    const error = prismaError('23503');

    expect(isForeignKeyViolation(error)).toBe(true);
    expect(isSlotTaken(error)).toBe(false);
  });

  it('does not classify other database errors', () => {
    const uniqueViolation = prismaError('23505');

    expect(isSlotTaken(uniqueViolation)).toBe(false);
    expect(isCheckViolation(uniqueViolation)).toBe(false);
    expect(isForeignKeyViolation(uniqueViolation)).toBe(false);
  });
});
