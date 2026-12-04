import { describe, expect, it, vi } from 'vitest';
import { MemoryCacheStore } from '../../src/shared/cache/CacheStore.js';
import { SingleFlightCache } from '../../src/shared/cache/SingleFlightCache.js';

function clock(start = '2026-12-03T10:00:00Z') {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    advance: (ms: number) => {
      current += ms;
    },
  };
}

describe('MemoryCacheStore', () => {
  it('returns undefined for an unknown key', async () => {
    expect(await new MemoryCacheStore<string>().get('missing')).toBeUndefined();
  });

  it('returns a stored value until it expires', async () => {
    const time = clock();
    const store = new MemoryCacheStore<string>(time.now);

    await store.set('key', 'value', 1000);
    time.advance(999);
    expect(await store.get('key')).toBe('value');

    time.advance(1);
    expect(await store.get('key')).toBeUndefined();
  });

  it('keeps keys separate and overwrites on set', async () => {
    const store = new MemoryCacheStore<number>();

    await store.set('a', 1, 1000);
    await store.set('b', 2, 1000);
    await store.set('a', 3, 1000);

    expect(await store.get('a')).toBe(3);
    expect(await store.get('b')).toBe(2);
  });

  it('stores falsy values', async () => {
    const store = new MemoryCacheStore<number>();

    await store.set('zero', 0, 1000);

    expect(await store.get('zero')).toBe(0);
  });
});

describe('SingleFlightCache', () => {
  function setup() {
    const time = clock();
    const cache = new SingleFlightCache<string>(new MemoryCacheStore<string>(time.now));
    return { time, cache };
  }

  it('loads once and serves later calls from the cache', async () => {
    const { cache } = setup();
    const load = vi.fn().mockResolvedValue({ value: 'data', ttlMs: 1000 });

    const first = await cache.getOrLoad('key', load);
    const second = await cache.getOrLoad('key', load);

    expect([first, second]).toEqual(['data', 'data']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shares one load between concurrent callers', async () => {
    const { cache } = setup();
    let release: (value: { value: string; ttlMs: number }) => void = () => undefined;
    const load = vi.fn(
      () => new Promise<{ value: string; ttlMs: number }>((resolve) => (release = resolve)),
    );

    const calls = Promise.all([
      cache.getOrLoad('key', load),
      cache.getOrLoad('key', load),
      cache.getOrLoad('key', load),
    ]);
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    release({ value: 'data', ttlMs: 1000 });

    expect(await calls).toEqual(['data', 'data', 'data']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('loads again after the entry expires', async () => {
    const { cache, time } = setup();
    const load = vi
      .fn()
      .mockResolvedValueOnce({ value: 'old', ttlMs: 1000 })
      .mockResolvedValueOnce({ value: 'new', ttlMs: 1000 });

    expect(await cache.getOrLoad('key', load)).toBe('old');
    time.advance(1000);
    expect(await cache.getOrLoad('key', load)).toBe('new');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not cache a value with no time to live', async () => {
    const { cache } = setup();
    const load = vi.fn().mockResolvedValue({ value: 'data', ttlMs: 0 });

    await cache.getOrLoad('key', load);
    await cache.getOrLoad('key', load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failure and lets the next call retry', async () => {
    const { cache } = setup();
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ value: 'data', ttlMs: 1000 });

    await expect(cache.getOrLoad('key', load)).rejects.toThrow('boom');
    expect(await cache.getOrLoad('key', load)).toBe('data');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('rejects every concurrent caller when the shared load fails', async () => {
    const { cache } = setup();
    const load = vi.fn().mockRejectedValue(new Error('boom'));

    const results = await Promise.allSettled([
      cache.getOrLoad('key', load),
      cache.getOrLoad('key', load),
    ]);

    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('loads different keys independently', async () => {
    const { cache } = setup();
    const load = vi.fn(async (value: string) => ({ value, ttlMs: 1000 }));

    const [a, b] = await Promise.all([
      cache.getOrLoad('a', () => load('A')),
      cache.getOrLoad('b', () => load('B')),
    ]);

    expect([a, b]).toEqual(['A', 'B']);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
