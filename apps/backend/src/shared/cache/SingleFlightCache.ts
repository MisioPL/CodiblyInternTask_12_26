import type { CacheStore } from './CacheStore.js';

export interface Loaded<V> {
  value: V;
  ttlMs: number;
}

// While one load for a key is running, concurrent callers wait for it instead of starting
// their own. Failures are not cached, so the next call tries again.
export class SingleFlightCache<V> {
  private readonly inFlight = new Map<string, Promise<V>>();

  constructor(private readonly store: CacheStore<V>) {}

  async getOrLoad(key: string, load: () => Promise<Loaded<V>>): Promise<V> {
    const cached = await this.store.get(key);
    if (cached !== undefined) return cached;

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const request = this.loadAndStore(key, load).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, request);
    return request;
  }

  private async loadAndStore(key: string, load: () => Promise<Loaded<V>>): Promise<V> {
    const { value, ttlMs } = await load();
    if (ttlMs > 0) await this.store.set(key, value, ttlMs);
    return value;
  }
}
