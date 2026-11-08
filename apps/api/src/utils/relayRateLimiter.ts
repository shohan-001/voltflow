/**
 * In-Memory Sliding Window Rate Limiter for Relay Commands
 *
 * Enforces per-(user, device) rate limiting: max 10 requests per 60 seconds.
 * Periodic cleanup with unref() ensures the timer does not block process termination.
 */
export class InMemoryRelayRateLimiter {
  private requests = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(maxRequests = 10, windowMs = 60000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;

    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, windowMs);

    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  /**
   * Attempts to consume 1 request token for the given key.
   * Returns true if request is permitted, false if rate limited.
   */
  public checkAndRecord(key: string): boolean {
    const now = Date.now();
    const threshold = now - this.windowMs;
    const history = (this.requests.get(key) || []).filter((t) => t > threshold);

    if (history.length >= this.maxRequests) {
      this.requests.set(key, history);
      return false; // Rate limit exceeded
    }

    history.push(now);
    this.requests.set(key, history);
    return true; // Allowed
  }

  public cleanup(): void {
    const threshold = Date.now() - this.windowMs;
    for (const [key, timestamps] of this.requests.entries()) {
      const active = timestamps.filter((t) => t > threshold);
      if (active.length === 0) {
        this.requests.delete(key);
      } else {
        this.requests.set(key, active);
      }
    }
  }

  public close(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}
