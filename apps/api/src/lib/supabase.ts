import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type VoltFlowSupabaseClient = SupabaseClient;

/**
 * Creates the Supabase service-role client used by backend operations.
 * Operates with full database administrative privileges to bypass RLS for ingestion
 * and user provisioning.
 */
export function createSupabaseServiceClient(
  supabaseUrl: string,
  serviceRoleKey: string
): VoltFlowSupabaseClient {
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
