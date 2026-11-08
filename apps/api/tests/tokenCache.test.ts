import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TokenAuthCache } from '../src/lib/tokenCache';

describe('TokenAuthCache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stores and retrieves cached user before expiration', () => {
    const cache = new TokenAuthCache(30, 5000, 10000);
    cache.set('token-1', {
      userId: 'user-1',
      email: 'user1@example.com',
      isAdmin: false,
    });

    expect(cache.size()).toBe(1);
    const item = cache.get('token-1');
    expect(item).not.toBeNull();
    expect(item?.email).toBe('user1@example.com');
    cache.close();
  });

  it('invalidates and clears entries on demand', () => {
    const cache = new TokenAuthCache(30, 5000, 10000);
    cache.set('token-1', { userId: 'u1', email: 'u1@example.com', isAdmin: false });
    cache.set('token-2', { userId: 'u2', email: 'u2@example.com', isAdmin: true });
    expect(cache.size()).toBe(2);

    cache.invalidate('token-1');
    expect(cache.size()).toBe(1);
    expect(cache.get('token-1')).toBeNull();

    cache.clear();
    expect(cache.size()).toBe(0);
    cache.close();
  });

  it('sweeps expired entries periodically without requiring get() calls', () => {
    // TTL 5 seconds, sweep interval 1 second
    const cache = new TokenAuthCache(5, 5000, 1000);
    cache.set('token-a', { userId: 'a', email: 'a@example.com', isAdmin: false });
    cache.set('token-b', { userId: 'b', email: 'b@example.com', isAdmin: false });
    expect(cache.size()).toBe(2);

    // Advance time past TTL and past sweep timer
    vi.advanceTimersByTime(6000);

    // Verify cache size dropped to 0 WITHOUT invoking cache.get()
    expect(cache.size()).toBe(0);
    cache.close();
  });

  it('stays within maxSize by evicting oldest entries when exceeded', () => {
    const maxSize = 5;
    const cache = new TokenAuthCache(60, maxSize, 10000);

    // Insert 10 distinct tokens
    for (let i = 1; i <= 10; i++) {
      cache.set(`token-${i}`, {
        userId: `user-${i}`,
        email: `user${i}@example.com`,
        isAdmin: false,
      });
    }

    // Cache size must not exceed maxSize
    expect(cache.size()).toBe(maxSize);

    // Oldest tokens 1-5 should have been evicted
    for (let i = 1; i <= 5; i++) {
      expect(cache.get(`token-${i}`)).toBeNull();
    }

    // Newer tokens 6-10 should still be present
    for (let i = 6; i <= 10; i++) {
      expect(cache.get(`token-${i}`)).not.toBeNull();
    }

    cache.close();
  });

  it('stops periodic sweep timer when close() is invoked', () => {
    const cache = new TokenAuthCache(5, 5000, 1000);
    cache.set('token-x', { userId: 'x', email: 'x@example.com', isAdmin: false });

    cache.close();

    // Advance timers after close
    vi.advanceTimersByTime(10000);

    // Because timer was stopped, sweep did not run automatically
    // The entry expired, but hasn't been swept until explicitly read or swept
    expect(cache.size()).toBe(1);
    expect(cache.get('token-x')).toBeNull(); // lazy purge on get
    expect(cache.size()).toBe(0);
  });
});
