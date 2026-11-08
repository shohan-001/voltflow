/**
 * In-Memory Claim Code Rate Limiter
 *
 * Implements a two-tiered failure budget:
 * 1. Primary key: `${ip}:${deviceId}` for public registration, or `${userId}:${deviceId}` for member join.
 *    Limit: 10 failures / hour.
 * 2. Device backstop key: `device:${deviceId}`.
 *    Limit: 200 failures / hour.
 *
 * WHY A DUAL-KEY ARCHITECTURE?
 * If the rate limiter enforced a strict low limit (e.g. 10 attempts) purely on the deviceId alone,
 * a malicious adversary could intentionally submit 10 bad claim codes for a target meter MAC,
 * locking the legitimate hardware owner out of registration or onboarding (Denial-of-Service / Lockout attack).
 * We therefore track failures per client (IP/User + deviceId) with a strict budget of 10 failures/hour,
 * while maintaining a much higher global device backstop (200 failures/hour) to defeat distributed
 * brute-force attacks across many rotating IP addresses.
 *
 * BUDGET CONSUMPTION RULES:
 * - Read-only inspection: `isBlocked(key, deviceId)` is called before cryptographic verification.
 * - Failure recording: `recordFailure(key, deviceId)` is invoked ONLY when the claim code verification fails.
 * - Successful attempts do NOT consume budget and clear the client's failure key (`clear(key)`).
 *
 * MEMORY SAFETY & SCALING:
 * - Unbounded map growth is prevented via an LRU-style hard maximum key count (`maxKeys`, default 10,000).
 *   When the limit is reached, the oldest inserted key is evicted.
 * - Periodic cleanup sweeps expired entries every 60 seconds with `unref()` so the Node.js event loop
 *   is never held open during shutdowns or unit tests.
 */
export class InMemoryDeviceRateLimiter {
  private attempts = new Map<string, number[]>();
  private readonly maxFailuresPerKey: number;
  private readonly deviceBackstopMaxFailures: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(
    maxFailuresPerKey = 10,
    windowMs = 3600 * 1000,
    deviceBackstopMaxFailures = 200,
    maxKeys = 10000
  ) {
    this.maxFailuresPerKey = maxFailuresPerKey;
    this.windowMs = windowMs;
    this.deviceBackstopMaxFailures = deviceBackstopMaxFailures;
    this.maxKeys = maxKeys;

    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, 60000);
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  /**
   * Read-only check whether the primary key or device backstop has exceeded its failure budget.
   */
  public isBlocked(key: string, deviceId?: string): boolean {
    const now = Date.now();
    // 1. Check primary client key (10 failures / window)
    if (this.isKeyExceeded(key, this.maxFailuresPerKey, now)) {
      return true;
    }
    // 2. Check device backstop key (200 failures / window)
    if (deviceId) {
      const backstopKey = `device:${deviceId.toLowerCase()}`;
      if (this.isKeyExceeded(backstopKey, this.deviceBackstopMaxFailures, now)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Records a failure for the primary key and the global device backstop.
   */
  public recordFailure(key: string, deviceId?: string): void {
    const now = Date.now();
    this.recordSingleKey(key, now);
    if (deviceId) {
      this.recordSingleKey(`device:${deviceId.toLowerCase()}`, now);
    }
  }

  /**
   * Clears the failure history for a successful client key.
   */
  public clear(key: string): void {
    this.attempts.delete(key);
  }

  /**
   * Resets a specific key or all tracked keys.
   */
  public reset(key?: string): void {
    if (key) {
      this.attempts.delete(key);
      this.attempts.delete(`device:${key.toLowerCase()}`);
    } else {
      this.attempts.clear();
    }
  }

  /**
   * Legacy backward-compatibility method.
   */
  public checkAndRecord(key: string): boolean {
    if (this.isBlocked(key)) {
      return false;
    }
    this.recordFailure(key);
    return true;
  }

  /**
   * Returns current count of tracked keys in memory.
   */
  public get size(): number {
    return this.attempts.size;
  }

  /**
   * Stops the background cleanup interval.
   */
  public destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  /**
   * Periodic garbage collection of expired timestamps and stale keys.
   */
  public cleanup(): void {
    const now = Date.now();
    for (const [key, timestamps] of this.attempts.entries()) {
      const active = timestamps.filter((ts) => now - ts < this.windowMs);
      if (active.length === 0) {
        this.attempts.delete(key);
      } else {
        this.attempts.set(key, active);
      }
    }
  }

  private isKeyExceeded(key: string, limit: number, now: number): boolean {
    const timestamps = this.attempts.get(key);
    if (!timestamps || timestamps.length === 0) return false;
    const active = timestamps.filter((ts) => now - ts < this.windowMs);
    return active.length >= limit;
  }

  private recordSingleKey(key: string, now: number): void {
    let timestamps = this.attempts.get(key);
    if (!timestamps) {
      if (this.attempts.size >= this.maxKeys) {
        // Evict oldest entry (Map maintains insertion order)
        const oldestKey = this.attempts.keys().next().value;
        if (oldestKey !== undefined) {
          this.attempts.delete(oldestKey);
        }
      }
      timestamps = [];
    }
    timestamps = timestamps.filter((ts) => now - ts < this.windowMs);
    timestamps.push(now);
    // Delete and re-set to update insertion order (LRU)
    this.attempts.delete(key);
    this.attempts.set(key, timestamps);
  }
}
