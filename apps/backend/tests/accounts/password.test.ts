import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  spendTimeLikeAVerification,
  verifyPassword,
} from '../../src/modules/accounts/password.js';

describe('passwords', () => {
  it('accepts the password that was hashed, digits only included', async () => {
    const hash = await hashPassword('123456');

    expect(await verifyPassword('123456', hash)).toBe(true);
  });

  it('refuses another password', async () => {
    const hash = await hashPassword('123456');

    expect(await verifyPassword('123457', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('salts every hash, so equal passwords look different', async () => {
    expect(await hashPassword('123456')).not.toBe(await hashPassword('123456'));
  });

  it('does not keep the password in the hash', async () => {
    expect(await hashPassword('super-secret-pass')).not.toContain('super-secret-pass');
  });

  it('treats the same text in two Unicode forms as one password', async () => {
    const hash = await hashPassword('zażółć́');

    expect(await verifyPassword('zażółć́'.normalize('NFC'), hash)).toBe(true);
  });

  it('refuses a hash it does not understand', async () => {
    expect(await verifyPassword('x', 'plain')).toBe(false);
    expect(await verifyPassword('x', 'bcrypt:a:b')).toBe(false);
  });

  it('answers false after the same effort for a login that does not exist', async () => {
    expect(await spendTimeLikeAVerification('123456')).toBe(false);
  });
});
