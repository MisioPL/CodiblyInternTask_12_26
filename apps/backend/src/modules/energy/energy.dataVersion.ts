import { createHash } from 'node:crypto';
import type { UkDate } from '../../shared/time.js';
import { FUELS } from './energy.constants.js';
import type { Slot } from './energy.types.js';

// Fingerprint of the normalized forecast: same dates and slot values give the same version,
// so anything derived from the data can be reused until the version changes.
export function computeDataVersion(dates: UkDate[], slots: Slot[]): string {
  const hash = createHash('sha256');
  hash.update(dates.join(','));
  for (const slot of slots) {
    hash.update(`|${slot.from.toISOString()}`);
    for (const fuel of FUELS) {
      hash.update(`:${slot.fuels[fuel]}`);
    }
  }
  return hash.digest('hex').slice(0, 16);
}
