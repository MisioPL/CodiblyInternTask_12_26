import type { ApiErrorBody, ErrorMapper } from '../shared/errors/errorHandler.js';
import { isForeignKeyViolation, isSlotTaken } from './errors.js';

// What the API answers for the database rules that clients can run into.
export const mapDatabaseError: ErrorMapper = (error) => {
  if (isSlotTaken(error)) {
    const body: ApiErrorBody = {
      code: 'SLOT_TAKEN',
      message: 'The charger is already reserved in the requested time',
    };
    return { status: 409, body };
  }
  if (isForeignKeyViolation(error)) {
    const body: ApiErrorBody = { code: 'NOT_FOUND', message: 'Referenced resource not found' };
    return { status: 404, body };
  }
  return undefined;
};
