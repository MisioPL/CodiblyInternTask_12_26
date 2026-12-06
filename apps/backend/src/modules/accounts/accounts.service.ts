import { randomUUID } from 'node:crypto';
import { isUniqueViolation } from '../../db/errors.js';
import { ConflictError } from '../../shared/errors/ConflictError.js';
import { TooManyRequestsError } from '../../shared/errors/TooManyRequestsError.js';
import { UnauthorizedError } from '../../shared/errors/UnauthorizedError.js';
import type { AccountsRepository } from './accounts.repository.js';
import type { Credentials } from './accounts.schema.js';
import { LoginAttempts } from './loginAttempts.js';
import { hashPassword, spendTimeLikeAVerification, verifyPassword } from './password.js';
import { ANONYMOUS_DAYS, createSessionToken } from './session.js';

export interface SessionDto {
  login: string;
  token: string;
}

export class AccountsService {
  private readonly attempts: LoginAttempts;

  constructor(
    private readonly repository: AccountsRepository,
    private readonly secret: string,
    private readonly now: () => Date = () => new Date(),
    attempts?: LoginAttempts,
  ) {
    this.attempts = attempts ?? new LoginAttempts(now);
  }

  // The identity of a browser that has no account: an id made here, so that nobody can pick an id
  // that belongs to somebody else, signed so that it cannot be changed.
  startAnonymous(): { token: string } {
    return { token: createSessionToken(randomUUID(), this.secret, this.now(), ANONYMOUS_DAYS) };
  }

  // The account takes over the anonymous id of the browser it is made in, and with it every
  // reservation that was made from that browser so far.
  async register(userId: string, { login, password }: Credentials): Promise<SessionDto> {
    if (await this.repository.findByUserId(userId)) {
      throw new ConflictError(
        'BROWSER_ALREADY_LINKED',
        'The reservations of this browser already belong to an account',
      );
    }
    if (await this.repository.findByLogin(login)) throw loginTaken();

    try {
      await this.repository.create({ login, passwordHash: await hashPassword(password), userId });
    } catch (error) {
      // Somebody took the login, or this browser, between the checks above and the insert.
      if (isUniqueViolation(error)) throw loginTaken();
      throw error;
    }
    return { login, token: createSessionToken(userId, this.secret, this.now()) };
  }

  async login({ login, password }: Credentials): Promise<SessionDto> {
    // Refused before the password is looked at: a right guess after the limit must not get in.
    if (this.attempts.isLocked(login)) {
      throw new TooManyRequestsError(
        'LOGIN_LOCKED',
        'Too many wrong passwords for this login, try again in an hour',
      );
    }
    const account = await this.repository.findByLogin(login);
    const valid = account
      ? await verifyPassword(password, account.passwordHash)
      : await spendTimeLikeAVerification(password);
    if (!account || !valid) {
      this.attempts.fail(login);
      throw new UnauthorizedError('INVALID_CREDENTIALS', 'Wrong login or password');
    }
    this.attempts.clear(login);
    return { login: account.login, token: createSessionToken(account.userId, this.secret, this.now()) };
  }

  async whoIs(userId: string): Promise<{ login: string } | null> {
    const account = await this.repository.findByUserId(userId);
    return account && { login: account.login };
  }
}

function loginTaken(): ConflictError {
  return new ConflictError('LOGIN_TAKEN', 'This login is already taken');
}
