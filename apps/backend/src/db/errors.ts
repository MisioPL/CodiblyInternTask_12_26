// Postgres SQLSTATE codes the application reacts to.
const EXCLUSION_VIOLATION = '23P01';
const FOREIGN_KEY_VIOLATION = '23503';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

// Prisma reports errors raised by the Postgres driver as P2039 and keeps the original SQLSTATE
// in `meta.driverAdapterError.cause.originalCode`. The lookup is duck-typed on purpose so
// the error handler does not depend on Prisma classes.
export function postgresCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;

  const meta = (error as { meta?: unknown }).meta;
  if (typeof meta === 'object' && meta !== null) {
    const adapterError = (meta as { driverAdapterError?: unknown }).driverAdapterError;
    if (typeof adapterError === 'object' && adapterError !== null) {
      const cause = (adapterError as { cause?: unknown }).cause;
      if (typeof cause === 'object' && cause !== null) {
        const code = (cause as { originalCode?: unknown }).originalCode;
        if (typeof code === 'string') return code;
      }
    }
  }
  return undefined;
}

// Two reservations of one charger overlap in time.
export const isSlotTaken = (error: unknown): boolean =>
  postgresCodeOf(error) === EXCLUSION_VIOLATION;

// The row points at a record that does not exist (for example an unknown charger).
export const isForeignKeyViolation = (error: unknown): boolean =>
  postgresCodeOf(error) === FOREIGN_KEY_VIOLATION;

// A CHECK constraint failed (start on a half hour, whole-hour length, 1-6 h, end after start).
export const isCheckViolation = (error: unknown): boolean =>
  postgresCodeOf(error) === CHECK_VIOLATION;

// A UNIQUE constraint failed (for example a login that is taken).
export const isUniqueViolation = (error: unknown): boolean =>
  postgresCodeOf(error) === UNIQUE_VIOLATION;
