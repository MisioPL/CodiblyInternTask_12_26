import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'ev-charging-user-id';

// The id is cached per module, so every test loads a fresh copy.
async function loadGetUserId() {
  vi.resetModules();
  return (await import('../src/lib/userId')).getUserId;
}

beforeEach(() => {
  localStorage.clear();
});

describe('getUserId', () => {
  it('creates a UUID and stores it', async () => {
    const getUserId = await loadGetUserId();

    const id = getUserId();

    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(localStorage.getItem(KEY)).toBe(id);
  });

  it('returns the same id on every call', async () => {
    const getUserId = await loadGetUserId();
    expect(getUserId()).toBe(getUserId());
  });

  it('reuses the id stored by an earlier visit', async () => {
    localStorage.setItem(KEY, 'stored-id');
    const getUserId = await loadGetUserId();
    expect(getUserId()).toBe('stored-id');
  });

  it('still works when storage is unavailable', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const getUserId = await loadGetUserId();

    const id = getUserId();

    expect(id).toBeTruthy();
    expect(getUserId()).toBe(id);
    getItem.mockRestore();
    setItem.mockRestore();
  });
});
