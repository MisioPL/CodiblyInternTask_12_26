import type { PrismaClient } from '../../db/client.js';

export interface AccountRecord {
  login: string;
  passwordHash: string;
  userId: string;
}

export interface AccountsRepository {
  // Throws a unique violation when the login or the user id is taken.
  create(account: AccountRecord): Promise<AccountRecord>;
  findByLogin(login: string): Promise<AccountRecord | null>;
  findByUserId(userId: string): Promise<AccountRecord | null>;
}

const select = { login: true, passwordHash: true, userId: true } as const;

export class PrismaAccountsRepository implements AccountsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(account: AccountRecord): Promise<AccountRecord> {
    return this.prisma.account.create({ data: account, select });
  }

  findByLogin(login: string): Promise<AccountRecord | null> {
    return this.prisma.account.findUnique({ where: { login }, select });
  }

  findByUserId(userId: string): Promise<AccountRecord | null> {
    return this.prisma.account.findUnique({ where: { userId }, select });
  }
}
