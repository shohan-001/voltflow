-- ============================================================================
-- VoltFlow Supabase Database Migration
-- Architecture: Plain PostgreSQL + Supabase Auth (No TimescaleDB)
-- Hardware: ESP32 + PZEM-004T v3 (Scalar electrical telemetry)
-- ============================================================================

-- Ensure standard extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. PROFILES TABLE (Mirrors auth.users)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.profiles IS 'User profile metadata extending Supabase auth.users. is_admin is system-protected.';

-- ============================================================================
-- 2. DEVICES TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.devices (
  -- id is strictly 12 lowercase hexadecimal characters (derived from ESP32 WiFi MAC address)
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{12}$'),
  name text NOT NULL,
  location_tag text,
  tariff_per_kwh_lkr numeric(10,2) NOT NULL DEFAULT 42.00,
  max_members int NOT NULL DEFAULT 5 CHECK (max_members >= 1),
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  claimed_at timestamptz,
  last_seen_at timestamptz,
  online boolean NOT NULL DEFAULT false,
  relay_state text NOT NULL DEFAULT 'ON' CHECK (relay_state IN ('ON', 'OFF')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.devices IS 'Registered smart meter devices. id is 12 lowercase hex characters.';
COMMENT ON COLUMN public.devices.max_members IS 'Maximum allowed approved members including the owner (default 5).';

-- ============================================================================
-- 3. DEVICE SECRETS TABLE (Separate from devices, invisible to all clients)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.device_secrets (
  device_id text PRIMARY KEY REFERENCES public.devices(id) ON DELETE CASCADE,
  claim_code_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.device_secrets IS 'Sensitive device credentials. NO client role (anon/authenticated) may ever access this table.';

-- ============================================================================
-- 4. DEVICE MEMBERS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.device_members (
  device_id text NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (device_id, user_id)
);

COMMENT ON TABLE public.device_members IS 'Membership and access requests for smart meters.';
CREATE INDEX IF NOT EXISTS idx_device_members_user ON public.device_members(user_id);
CREATE INDEX IF NOT EXISTS idx_device_members_status ON public.device_members(device_id, status);

-- ============================================================================
-- 5. READINGS RAW TABLE (High-frequency 1 Hz Ingestion Buffer)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.readings_raw (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id text NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  received_at timestamptz NOT NULL DEFAULT now(),
  device_ts timestamptz, -- Optional device RTC timestamp preserved for drift analysis
  seq bigint NOT NULL,
  voltage numeric(6,2) NOT NULL,
  current numeric(6,3) NOT NULL,
  frequency numeric(5,2) NOT NULL,
  active_power numeric(7,2) NOT NULL,
  apparent_power numeric(7,2) NOT NULL,
  reactive_power numeric(7,2) NOT NULL, -- magnitude-only |Q| >= 0
  power_factor numeric(4,3) NOT NULL, -- unsigned 0..1
  active_energy numeric(10,4) NOT NULL,
  reactive_energy numeric(10,4) NOT NULL,
  relay text NOT NULL CHECK (relay IN ('ON', 'OFF'))
);

COMMENT ON TABLE public.readings_raw IS 'Raw 1 Hz telemetry readings ingested by Fastify from MQTT. Retained for 72 hours.';
COMMENT ON COLUMN public.readings_raw.received_at IS 'Authoritative backend ingestion timestamp.';
COMMENT ON COLUMN public.readings_raw.reactive_power IS 'Magnitude-only derived reactive power in var. Must never be displayed with sign or phase direction.';

CREATE INDEX IF NOT EXISTS idx_readings_raw_device_received
  ON public.readings_raw (device_id, received_at DESC);

-- ============================================================================
-- 6. READINGS 1M TABLE (Aggregated 1-Minute Rollups for History & Analytics)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.readings_1m (
  device_id text NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  bucket timestamptz NOT NULL,
  voltage_avg numeric(6,2),
  voltage_min numeric(6,2),
  voltage_max numeric(6,2),
  current_avg numeric(6,3),
  current_min numeric(6,3),
  current_max numeric(6,3),
  active_power_avg numeric(7,2),
  active_power_min numeric(7,2),
  active_power_max numeric(7,2),
  apparent_power_avg numeric(7,2),
  reactive_power_avg numeric(7,2),
  power_factor_avg numeric(4,3),
  frequency_avg numeric(5,2),
  active_energy_last numeric(10,4),
  reactive_energy_last numeric(10,4),
  sample_count int NOT NULL,
  PRIMARY KEY (device_id, bucket)
);

COMMENT ON TABLE public.readings_1m IS 'Permanent 1-minute rollup table for historical charts and reporting.';

CREATE INDEX IF NOT EXISTS idx_readings_1m_device_bucket
  ON public.readings_1m (device_id, bucket DESC);

-- ============================================================================
-- 7. RELAY COMMANDS TABLE (Audit Trail)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.relay_commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id text NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  target text NOT NULL CHECK (target IN ('ON', 'OFF')),
  status text NOT NULL CHECK (status IN ('requested', 'confirmed', 'timeout')) DEFAULT 'requested',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

COMMENT ON TABLE public.relay_commands IS 'Audit log of remote relay actuation requests.';

CREATE INDEX IF NOT EXISTS idx_relay_commands_device_created
  ON public.relay_commands (device_id, created_at DESC);

-- ============================================================================
-- 8. TRIGGER: AUTOMATIC PROFILE CREATION ON USER SIGNUP
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, is_admin)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    false
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 9. ATOMIC MEMBERSHIP & CLAIM FUNCTIONS (SECURITY DEFINER)
-- ============================================================================

/**
 * join_device
 * Atomically claim an unowned device as owner OR register a pending membership request.
 * Locks the device row with FOR UPDATE to prevent concurrency races.
 * Note: Claim code hash validation is performed in the Fastify backend before calling this function.
 */
CREATE OR REPLACE FUNCTION public.join_device(p_user uuid, p_device text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dev record;
  v_pending_count int;
BEGIN
  IF p_user IS NULL THEN
    RETURN 'DEVICE_UNKNOWN';
  END IF;

  -- 1. Row-level lock on device
  SELECT id, owner_id, max_members INTO v_dev
  FROM public.devices
  WHERE id = p_device
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'DEVICE_UNKNOWN';
  END IF;

  -- 2. Prevent duplicate requests / memberships
  IF EXISTS (
    SELECT 1 FROM public.device_members
    WHERE device_id = p_device AND user_id = p_user
  ) THEN
    RETURN 'ALREADY_MEMBER';
  END IF;

  -- 3. First user to claim becomes the owner
  IF v_dev.owner_id IS NULL THEN
    UPDATE public.devices
    SET owner_id = p_user,
        claimed_at = now(),
        updated_at = now()
    WHERE id = p_device;

    INSERT INTO public.device_members (
      device_id, user_id, role, status, requested_at, decided_at, decided_by
    ) VALUES (
      p_device, p_user, 'owner', 'approved', now(), now(), p_user
    );

    RETURN 'OWNER_CREATED';
  END IF;

  -- 4. Device has owner: Enforce pending queue cap (maximum 10 pending requests)
  SELECT count(*) INTO v_pending_count
  FROM public.device_members
  WHERE device_id = p_device AND status = 'pending';

  IF v_pending_count >= 10 THEN
    RETURN 'PENDING_LIMIT_REACHED';
  END IF;

  -- 5. Insert pending applicant
  INSERT INTO public.device_members (
    device_id, user_id, role, status, requested_at
  ) VALUES (
    p_device, p_user, 'member', 'pending', now()
  );

  RETURN 'PENDING';
END;
$$;

/**
 * approve_member
 * Atomically approves a pending member request if caller is the verified owner
 * and total approved members do not exceed devices.max_members.
 */
CREATE OR REPLACE FUNCTION public.approve_member(p_owner uuid, p_device text, p_user uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dev record;
  v_approved_count int;
  v_member_status text;
BEGIN
  -- 1. Row-level lock on device
  SELECT id, owner_id, max_members INTO v_dev
  FROM public.devices
  WHERE id = p_device
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'NOT_FOUND';
  END IF;

  -- 2. Caller must be the recorded owner
  IF v_dev.owner_id IS DISTINCT FROM p_owner THEN
    RETURN 'NOT_OWNER';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.device_members
    WHERE device_id = p_device
      AND user_id = p_owner
      AND role = 'owner'
      AND status = 'approved'
  ) THEN
    RETURN 'NOT_OWNER';
  END IF;

  -- 3. Target user must be currently in 'pending' status
  SELECT status INTO v_member_status
  FROM public.device_members
  WHERE device_id = p_device AND user_id = p_user
  FOR UPDATE;

  IF NOT FOUND OR v_member_status <> 'pending' THEN
    RETURN 'NOT_FOUND';
  END IF;

  -- 4. Enforce approved member cap (including owner)
  SELECT count(*) INTO v_approved_count
  FROM public.device_members
  WHERE device_id = p_device AND status = 'approved';

  IF v_approved_count >= v_dev.max_members THEN
    RETURN 'CAP_REACHED';
  END IF;

  -- 5. Approve member
  UPDATE public.device_members
  SET status = 'approved',
      decided_at = now(),
      decided_by = p_owner
  WHERE device_id = p_device AND user_id = p_user;

  RETURN 'APPROVED';
END;
$$;

-- Secure functions: Revoke execute from public client roles
REVOKE ALL ON FUNCTION public.join_device(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_device(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.approve_member(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_member(uuid, text, uuid) TO service_role;

-- ============================================================================
-- 10. ROW LEVEL SECURITY (RLS) POLICIES
-- Default Deny on all tables. Anon gets zero access.
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.readings_raw ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.readings_1m ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relay_commands ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- PROFILES RLS
-- ----------------------------------------------------------------------------
-- Users can view their own profile
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid());

-- Users can update only their full_name; is_admin cannot be altered by client
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid() AND
    is_admin = (SELECT p.is_admin FROM public.profiles p WHERE p.id = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- DEVICES RLS
-- Approved members (and owner) can view device info.
-- Writes are strictly handled by service_role (backend).
-- ----------------------------------------------------------------------------
CREATE POLICY devices_select_approved_members ON public.devices
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.device_members dm
      WHERE dm.device_id = devices.id
        AND dm.user_id = auth.uid()
        AND dm.status = 'approved'
    )
  );

-- ----------------------------------------------------------------------------
-- DEVICE SECRETS RLS
-- Zero policies for anon or authenticated. Only service_role can access.
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- DEVICE MEMBERS RLS
-- A user can see their own membership rows, OR all rows for devices they own.
-- ----------------------------------------------------------------------------
CREATE POLICY device_members_select ON public.device_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR
    EXISTS (
      SELECT 1 FROM public.devices d
      WHERE d.id = device_members.device_id
        AND d.owner_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- READINGS RAW RLS
-- Approved members can read raw telemetry for their authorized devices.
-- ----------------------------------------------------------------------------
CREATE POLICY readings_raw_select_approved ON public.readings_raw
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.device_members dm
      WHERE dm.device_id = readings_raw.device_id
        AND dm.user_id = auth.uid()
        AND dm.status = 'approved'
    )
  );

-- ----------------------------------------------------------------------------
-- READINGS 1M RLS
-- Approved members can read 1-minute historical rollups.
-- ----------------------------------------------------------------------------
CREATE POLICY readings_1m_select_approved ON public.readings_1m
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.device_members dm
      WHERE dm.device_id = readings_1m.device_id
        AND dm.user_id = auth.uid()
        AND dm.status = 'approved'
    )
  );

-- ----------------------------------------------------------------------------
-- RELAY COMMANDS RLS
-- Approved members can inspect relay command audit logs.
-- ----------------------------------------------------------------------------
CREATE POLICY relay_commands_select_approved ON public.relay_commands
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.device_members dm
      WHERE dm.device_id = relay_commands.device_id
        AND dm.user_id = auth.uid()
        AND dm.status = 'approved'
    )
  );

-- ============================================================================
-- 11. ROLLUP & RETENTION WORKER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rollup_and_purge_readings()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 1. Roll up raw telemetry older than 1 minute into 1-minute buckets
  INSERT INTO public.readings_1m (
    device_id,
    bucket,
    voltage_avg, voltage_min, voltage_max,
    current_avg, current_min, current_max,
    active_power_avg, active_power_min, active_power_max,
    apparent_power_avg, reactive_power_avg,
    power_factor_avg, frequency_avg,
    active_energy_last, reactive_energy_last,
    sample_count
  )
  SELECT
    r.device_id,
    date_trunc('minute', r.received_at) AS bucket,
    round(avg(r.voltage), 2), min(r.voltage), max(r.voltage),
    round(avg(r.current), 3), min(r.current), max(r.current),
    round(avg(r.active_power), 2), min(r.active_power), max(r.active_power),
    round(avg(r.apparent_power), 2),
    round(avg(r.reactive_power), 2),
    round(avg(r.power_factor), 3),
    round(avg(r.frequency), 2),
    (ARRAY_AGG(r.active_energy ORDER BY r.received_at DESC))[1],
    (ARRAY_AGG(r.reactive_energy ORDER BY r.received_at DESC))[1],
    count(*)::int
  FROM public.readings_raw r
  WHERE r.received_at >= date_trunc('minute', now() - interval '10 minutes')
    AND r.received_at < date_trunc('minute', now())
  GROUP BY r.device_id, date_trunc('minute', r.received_at)
  ON CONFLICT (device_id, bucket) DO UPDATE SET
    voltage_avg = EXCLUDED.voltage_avg,
    voltage_min = EXCLUDED.voltage_min,
    voltage_max = EXCLUDED.voltage_max,
    current_avg = EXCLUDED.current_avg,
    current_min = EXCLUDED.current_min,
    current_max = EXCLUDED.current_max,
    active_power_avg = EXCLUDED.active_power_avg,
    active_power_min = EXCLUDED.active_power_min,
    active_power_max = EXCLUDED.active_power_max,
    apparent_power_avg = EXCLUDED.apparent_power_avg,
    reactive_power_avg = EXCLUDED.reactive_power_avg,
    power_factor_avg = EXCLUDED.power_factor_avg,
    frequency_avg = EXCLUDED.frequency_avg,
    active_energy_last = EXCLUDED.active_energy_last,
    reactive_energy_last = EXCLUDED.reactive_energy_last,
    sample_count = EXCLUDED.sample_count;

  -- 2. Purge raw readings older than 72 hours
  DELETE FROM public.readings_raw
  WHERE received_at < now() - interval '72 hours';
END;
$$;

-- Note for pg_cron:
-- Once pg_cron extension is enabled in Supabase Dashboard (Database -> Extensions),
-- run the following schedule command:
-- SELECT cron.schedule('rollup-readings-job', '* * * * *', 'SELECT public.rollup_and_purge_readings();');

-- ============================================================================
-- 12. HISTORICAL QUERY HELPER FUNCTION (SECURITY INVOKER)
-- ============================================================================

/**
 * get_history
 * Fetches time-bucketed aggregated telemetry from readings_1m.
 * Runs as SECURITY INVOKER so Row Level Security is strictly applied.
 * Supported buckets: '1m', '5m', '1h', '1d'.
 */
CREATE OR REPLACE FUNCTION public.get_history(
  p_device text,
  p_from timestamptz,
  p_to timestamptz,
  p_bucket text DEFAULT '1m'
)
RETURNS TABLE (
  bucket timestamptz,
  voltage_avg numeric,
  voltage_min numeric,
  voltage_max numeric,
  current_avg numeric,
  current_min numeric,
  current_max numeric,
  active_power_avg numeric,
  active_power_min numeric,
  active_power_max numeric,
  apparent_power_avg numeric,
  reactive_power_avg numeric,
  power_factor_avg numeric,
  frequency_avg numeric,
  active_energy_last numeric,
  reactive_energy_last numeric,
  sample_count bigint
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_bucket = '1m' THEN
    RETURN QUERY
    SELECT
      r.bucket,
      r.voltage_avg::numeric,
      r.voltage_min::numeric,
      r.voltage_max::numeric,
      r.current_avg::numeric,
      r.current_min::numeric,
      r.current_max::numeric,
      r.active_power_avg::numeric,
      r.active_power_min::numeric,
      r.active_power_max::numeric,
      r.apparent_power_avg::numeric,
      r.reactive_power_avg::numeric,
      r.power_factor_avg::numeric,
      r.frequency_avg::numeric,
      r.active_energy_last::numeric,
      r.reactive_energy_last::numeric,
      r.sample_count::bigint
    FROM public.readings_1m r
    WHERE r.device_id = p_device
      AND r.bucket >= p_from
      AND r.bucket <= p_to
    ORDER BY r.bucket ASC;

  ELSIF p_bucket = '5m' THEN
    RETURN QUERY
    SELECT
      date_bin(interval '5 minutes', r.bucket, timestamptz '2000-01-01 00:00:00+00') AS b,
      round(avg(r.voltage_avg), 2)::numeric,
      min(r.voltage_min)::numeric,
      max(r.voltage_max)::numeric,
      round(avg(r.current_avg), 3)::numeric,
      min(r.current_min)::numeric,
      max(r.current_max)::numeric,
      round(avg(r.active_power_avg), 2)::numeric,
      min(r.active_power_min)::numeric,
      max(r.active_power_max)::numeric,
      round(avg(r.apparent_power_avg), 2)::numeric,
      round(avg(r.reactive_power_avg), 2)::numeric,
      round(avg(r.power_factor_avg), 3)::numeric,
      round(avg(r.frequency_avg), 2)::numeric,
      (ARRAY_AGG(r.active_energy_last ORDER BY r.bucket DESC))[1]::numeric,
      (ARRAY_AGG(r.reactive_energy_last ORDER BY r.bucket DESC))[1]::numeric,
      sum(r.sample_count)::bigint
    FROM public.readings_1m r
    WHERE r.device_id = p_device
      AND r.bucket >= p_from
      AND r.bucket <= p_to
    GROUP BY b
    ORDER BY b ASC;

  ELSIF p_bucket = '1h' THEN
    RETURN QUERY
    SELECT
      date_bin(interval '1 hour', r.bucket, timestamptz '2000-01-01 00:00:00+00') AS b,
      round(avg(r.voltage_avg), 2)::numeric,
      min(r.voltage_min)::numeric,
      max(r.voltage_max)::numeric,
      round(avg(r.current_avg), 3)::numeric,
      min(r.current_min)::numeric,
      max(r.current_max)::numeric,
      round(avg(r.active_power_avg), 2)::numeric,
      min(r.active_power_min)::numeric,
      max(r.active_power_max)::numeric,
      round(avg(r.apparent_power_avg), 2)::numeric,
      round(avg(r.reactive_power_avg), 2)::numeric,
      round(avg(r.power_factor_avg), 3)::numeric,
      round(avg(r.frequency_avg), 2)::numeric,
      (ARRAY_AGG(r.active_energy_last ORDER BY r.bucket DESC))[1]::numeric,
      (ARRAY_AGG(r.reactive_energy_last ORDER BY r.bucket DESC))[1]::numeric,
      sum(r.sample_count)::bigint
    FROM public.readings_1m r
    WHERE r.device_id = p_device
      AND r.bucket >= p_from
      AND r.bucket <= p_to
    GROUP BY b
    ORDER BY b ASC;

  ELSIF p_bucket = '1d' THEN
    RETURN QUERY
    SELECT
      date_trunc('day', r.bucket) AS b,
      round(avg(r.voltage_avg), 2)::numeric,
      min(r.voltage_min)::numeric,
      max(r.voltage_max)::numeric,
      round(avg(r.current_avg), 3)::numeric,
      min(r.current_min)::numeric,
      max(r.current_max)::numeric,
      round(avg(r.active_power_avg), 2)::numeric,
      min(r.active_power_min)::numeric,
      max(r.active_power_max)::numeric,
      round(avg(r.apparent_power_avg), 2)::numeric,
      round(avg(r.reactive_power_avg), 2)::numeric,
      round(avg(r.power_factor_avg), 3)::numeric,
      round(avg(r.frequency_avg), 2)::numeric,
      (ARRAY_AGG(r.active_energy_last ORDER BY r.bucket DESC))[1]::numeric,
      (ARRAY_AGG(r.reactive_energy_last ORDER BY r.bucket DESC))[1]::numeric,
      sum(r.sample_count)::bigint
    FROM public.readings_1m r
    WHERE r.device_id = p_device
      AND r.bucket >= p_from
      AND r.bucket <= p_to
    GROUP BY b
    ORDER BY b ASC;

  ELSE
    RAISE EXCEPTION 'Invalid bucket: %. Supported values are 1m, 5m, 1h, 1d.', p_bucket;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_history(text, timestamptz, timestamptz, text) TO authenticated;
