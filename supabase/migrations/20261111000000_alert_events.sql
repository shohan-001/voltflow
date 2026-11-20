-- ============================================================================
-- Migration: 20261111000000_alert_events.sql
-- Purpose: Persistent audit log for grid excursions, safety limit breaches,
--          and device connectivity events.
-- Architecture: Plain PostgreSQL + Supabase Auth.
-- Security: Strict RLS with private.is_approved_member(device_id).
--           Writes restricted strictly to service_role (API ingest engine).
-- Idempotency: Safe to run repeatedly without errors or state divergence.
-- ============================================================================

-- 1. Create alert_events table if it does not exist
CREATE TABLE IF NOT EXISTS public.alert_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id text NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  kind text NOT NULL,
  severity text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  peak_value numeric,
  threshold numeric,
  message text,
  acknowledged_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  acknowledged_at timestamptz
);

-- Ensure columns exist (for idempotent schema evolution if table pre-existed)
ALTER TABLE public.alert_events
  ADD COLUMN IF NOT EXISTS device_id text REFERENCES public.devices(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS kind text,
  ADD COLUMN IF NOT EXISTS severity text,
  ADD COLUMN IF NOT EXISTS started_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS peak_value numeric,
  ADD COLUMN IF NOT EXISTS threshold numeric,
  ADD COLUMN IF NOT EXISTS message text,
  ADD COLUMN IF NOT EXISTS acknowledged_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;

-- Ensure NOT NULL and DEFAULT constraints on core columns
ALTER TABLE public.alert_events
  ALTER COLUMN device_id SET NOT NULL,
  ALTER COLUMN kind SET NOT NULL,
  ALTER COLUMN severity SET NOT NULL,
  ALTER COLUMN started_at SET NOT NULL,
  ALTER COLUMN started_at SET DEFAULT now();

-- Ensure CHECK constraints (DROP CONSTRAINT IF EXISTS before ADD CONSTRAINT)
ALTER TABLE public.alert_events
  DROP CONSTRAINT IF EXISTS chk_alert_events_kind;

ALTER TABLE public.alert_events
  ADD CONSTRAINT chk_alert_events_kind CHECK (
    kind IN (
      'voltage_sag',
      'voltage_surge',
      'frequency_low',
      'frequency_high',
      'overload_warning',
      'overload_critical',
      'current_high',
      'device_offline'
    )
  );

ALTER TABLE public.alert_events
  DROP CONSTRAINT IF EXISTS chk_alert_events_severity;

ALTER TABLE public.alert_events
  ADD CONSTRAINT chk_alert_events_severity CHECK (
    severity IN ('warning', 'critical')
  );

ALTER TABLE public.alert_events
  DROP CONSTRAINT IF EXISTS chk_alert_events_ended_at;

ALTER TABLE public.alert_events
  ADD CONSTRAINT chk_alert_events_ended_at CHECK (
    ended_at IS NULL OR ended_at >= started_at
  );

-- 2. Indexes for performance
-- High-frequency lookup for historical queries ordered newest first
CREATE INDEX IF NOT EXISTS idx_alert_events_device_started
  ON public.alert_events(device_id, started_at DESC);

-- Partial unique index ensuring at most ONE open alert per device per kind
CREATE UNIQUE INDEX IF NOT EXISTS idx_alert_events_device_kind_open
  ON public.alert_events(device_id, kind)
  WHERE ended_at IS NULL;

-- 3. Row Level Security (RLS)
ALTER TABLE public.alert_events ENABLE ROW LEVEL SECURITY;

-- SELECT policy: Approved members and device owners can view events for their devices
DROP POLICY IF EXISTS "Approved members can view device alert events"
  ON public.alert_events;

CREATE POLICY "Approved members can view device alert events"
  ON public.alert_events
  FOR SELECT
  TO authenticated
  USING (private.is_approved_member(device_id));

-- 4. Hardened Role Privileges (No client writes)
REVOKE ALL ON public.alert_events FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.alert_events FROM authenticated;
GRANT SELECT ON public.alert_events TO authenticated;
GRANT ALL ON public.alert_events TO service_role;

-- 5. 90-Day Retention Purge Function (service_role only)
CREATE OR REPLACE FUNCTION public.purge_old_alert_events()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM public.alert_events
  WHERE started_at < now() - interval '90 days';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

-- Secure retention function execution
REVOKE ALL ON FUNCTION public.purge_old_alert_events() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_old_alert_events() TO service_role;
