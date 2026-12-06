import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/db/client.js';
import { isUniqueViolation } from '../../src/db/errors.js';
import { PrismaAccountsRepository } from '../../src/modules/accounts/accounts.repository.js';
import { createTestPrisma, withPgClient } from '../helpers/db.js';

let prisma: PrismaClient;
let repository: PrismaAccountsRepository;

const account = (login: string, userId: string) => ({ login, passwordHash: 'scrypt:a:b', userId });

beforeAll(() => {
  prisma = createTestPrisma();
  repository = new PrismaAccountsRepository(prisma);
});

beforeEach(async () => {
  await prisma.account.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PrismaAccountsRepository', () => {
  it('finds an account by login and by owner', async () => {
    await repository.create(account('janek', 'user-1'));

    expect(await repository.findByLogin('janek')).toEqual(account('janek', 'user-1'));
    expect(await repository.findByUserId('user-1')).toEqual(account('janek', 'user-1'));
    expect(await repository.findByLogin('other')).toBeNull();
    expect(await repository.findByUserId('user-2')).toBeNull();
  });

  it('refuses a second account with the same login', async () => {
    await repository.create(account('janek', 'user-1'));

    await expect(repository.create(account('janek', 'user-2'))).rejects.toSatisfy(isUniqueViolation);
  });

  it('refuses a second account for the same owner', async () => {
    await repository.create(account('janek', 'user-1'));

    await expect(repository.create(account('marek', 'user-1'))).rejects.toSatisfy(isUniqueViolation);
  });

  it('refuses a login the database would not accept: capitals, spaces, too short', async () => {
    for (const login of ['Janek', 'ja nek', 'ab']) {
      await expect(
        withPgClient((client) =>
          client.query('INSERT INTO accounts (login, password_hash, user_id) VALUES ($1, $2, $3)', [
            login,
            'x',
            `owner-${login}`,
          ]),
        ),
      ).rejects.toThrow(/accounts_login_format/);
    }
  });
});
