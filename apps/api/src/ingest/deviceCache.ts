import { VoltFlowSupabaseClient } from '../lib/supabase';

interface CacheEntry {
  exists: boolean;
  expiresAt: number;
}

export class DeviceExistenceCache {
  private cache = new Map<string, CacheEntry>();
  private readonly positiveTtlMs: number;
  private readonly negativeTtlMs: number;
  private readonly supabase: VoltFlowSupabaseClient;

  constructor(
    supabase: VoltFlowSupabaseClient,
    positiveTtlMs = 60000,
    negativeTtlMs = 30000
  ) {
    this.supabase = supabase;
    this.positiveTtlMs = positiveTtlMs;
    this.negativeTtlMs = negativeTtlMs;
  }

  public async hasDevice(deviceId: string): Promise<boolean> {
    const normalized = deviceId.toLowerCase();
    const now = Date.now();
    const cached = this.cache.get(normalized);

    if (cached && cached.expiresAt > now) {
      return cached.exists;
    }

    try {
      const { data, error } = await this.supabase
        .from('devices')
        .select('id')
        .eq('id', normalized)
        .single();

      const exists = Boolean(!error && data?.id);
      this.cache.set(normalized, {
        exists,
        expiresAt: now + (exists ? this.positiveTtlMs : this.negativeTtlMs),
      });

      return exists;
    } catch {
      // In case of error querying DB, store negative TTL to avoid overwhelming DB
      this.cache.set(normalized, {
        exists: false,
        expiresAt: now + this.negativeTtlMs,
      });
      return false;
    }
  }

  public invalidate(deviceId: string): void {
    this.cache.delete(deviceId.toLowerCase());
  }

  public clear(): void {
    this.cache.clear();
  }
}
