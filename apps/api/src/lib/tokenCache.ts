import crypto from 'node:crypto';

export interface CachedAuthUser {
  userId: string;
  email: string;
  isAdmin: boolean;
  expiresAt: number;
}

export class TokenAuthCache {
  private cache = new Map<string, CachedAuthUser>();
  private readonly ttlMs: number;
  private readonly maxSize: number;
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(ttlSeconds = 30, maxSize = 5000, sweepIntervalMs = 10000) {
    this.ttlMs = ttlSeconds * 1000;
    this.maxSize = maxSize;

    this.sweepTimer = setInterval(() => {
      this.sweep();
    }, sweepIntervalMs);

    if (this.sweepTimer.unref) {
      this.sweepTimer.unref();
    }
  }

  public hashToken(token: string): string {
    return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  }

  public get(token: string): CachedAuthUser | null {
    const key = this.hashToken(token);
    const item = this.cache.get(key);
    if (!item) return null;

    if (Date.now() > item.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    return item;
  }

  public set(token: string, user: { userId: string; email: string; isAdmin: boolean }): void {
    const key = this.hashToken(token);
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      // Evict oldest inserted entry (Map preserves insertion order)
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(key, {
      ...user,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  public invalidate(token: string): void {
    const key = this.hashToken(token);
    this.cache.delete(key);
  }

  public clear(): void {
    this.cache.clear();
  }

  public size(): number {
    return this.cache.size;
  }

  public sweep(): void {
    const now = Date.now();
    for (const [key, item] of this.cache.entries()) {
      if (now > item.expiresAt) {
        this.cache.delete(key);
      }
    }
  }

  public close(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }
}
