import { HOUR_MS } from '../../shared/time.js';

export const MAX_FAILED_LOGINS = 8;
export const FAILED_LOGIN_WINDOW_MS = HOUR_MS;

interface Failures {
  count: number;
  since: number;
}

// Counts wrong passwords per login, whoever sends them, so a password cannot be guessed from many
// addresses either. After MAX_FAILED_LOGINS wrong passwords the login is closed for an hour, counted
// from the first of them; a right password clears the count. A login that does not exist is counted
// the same way, so the answer does not tell whether it exists. Kept in memory: a restart opens it
// again, and with several instances each would count on its own.
export class LoginAttempts {
  private readonly failures = new Map<string, Failures>();

  constructor(
    private readonly now: () => Date,
    private readonly max = MAX_FAILED_LOGINS,
    private readonly windowMs = FAILED_LOGIN_WINDOW_MS,
  ) {}

  isLocked(login: string): boolean {
    const entry = this.current(login);
    return entry !== undefined && entry.count >= this.max;
  }

  fail(login: string): void {
    const entry = this.current(login);
    if (entry) {
      entry.count += 1;
      return;
    }
    this.sweep();
    this.failures.set(login, { count: 1, since: this.now().getTime() });
  }

  clear(login: string): void {
    this.failures.delete(login);
  }

  private current(login: string): Failures | undefined {
    const entry = this.failures.get(login);
    if (entry && this.now().getTime() - entry.since >= this.windowMs) {
      this.failures.delete(login);
      return undefined;
    }
    return entry;
  }

  // Keeps the map from growing with every login ever tried.
  private sweep(): void {
    if (this.failures.size < 1000) return;
    for (const login of [...this.failures.keys()]) this.current(login);
  }
}
