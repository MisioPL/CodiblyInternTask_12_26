// Storage behind the cache. The in-memory implementation can be swapped for Redis
// without touching the code that uses it, which is why the methods are async.
export interface CacheStore<V> {
  get(key: string): Promise<V | undefined>;
  set(key: string, value: V, ttlMs: number): Promise<void>;
}

export class MemoryCacheStore<V> implements CacheStore<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  get(key: string): Promise<V | undefined> {
    const entry = this.entries.get(key);
    if (!entry) return Promise.resolve(undefined);
    if (entry.expiresAt <= this.now().getTime()) {
      this.entries.delete(key);
      return Promise.resolve(undefined);
    }
    return Promise.resolve(entry.value);
  }

  set(key: string, value: V, ttlMs: number): Promise<void> {
    this.entries.set(key, { value, expiresAt: this.now().getTime() + ttlMs });
    return Promise.resolve();
  }
}
