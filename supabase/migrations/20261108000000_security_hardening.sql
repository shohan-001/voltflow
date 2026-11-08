-- ============================================================================
-- VoltFlow Supabase Migration: Security Hardening & RLS De-recursion
-- File: 20261108000000_security_hardening.sql
-- ============================================================================

-- Note on Supabase Default Privileges:
-- In Supabase PostgreSQL, default privileges automatically grant EXECUTE to
-- anon and authenticated on newly created public functions.
-- Therefore, any security-critical, administrative, or background worker functions
-- must explicitly REVOKE permissions from PUBLIC, anon, and authenticated.

-- ----------------------------------------------------------------------------
-- PART A: FIX RLS RECURSION VIA PRIVATE SCHEMA HELPER FUNCTIONS
-- ----------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Helper 1: Check if current auth.uid() is an approved member of device
CREATE OR REPLACE FUNCTION private.is_approved_member(p_device text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.device_members
    WHERE device_id = p_device
      AND user_id = auth.uid()
      AND status = 'approved'
  );
$$;

-- Helper 2: Check if current auth.uid() is the recorded owner of device
CREATE OR REPLACE FUNCTION private.is_device_owner(p_device text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.devices
    WHERE id = p_device
      AND owner_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION private.is_approved_member(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_approved_member(text) TO authenticated;

REVOKE ALL ON FUNCTION private.is_device_owner(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_device_owner(text) TO authenticated;

-- Drop previous circular/subquery-dependent policies
DROP POLICY IF EXISTS devices_select_approved_members ON public.devices;
DROP POLICY IF EXISTS device_members_select ON public.device_members;
DROP POLICY IF EXISTS readings_raw_select_approved ON public.readings_raw;
DROP POLICY IF EXISTS readings_1m_select_approved ON public.readings_1m;
DROP POLICY IF EXISTS relay_commands_select_approved ON public.relay_commands;

-- Recreate SELECT policies using non-recursive SECURITY DEFINER helpers
CREATE POLICY devices_select_approved_members ON public.devices
  FOR SELECT TO authenticated
  USING (private.is_approved_member(id));

CREATE POLICY device_members_select ON public.device_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR
    private.is_device_owner(device_id)
  );

CREATE POLICY readings_raw_select_approved ON public.readings_raw
  FOR SELECT TO authenticated
  USING (private.is_approved_member(device_id));

CREATE POLICY readings_1m_select_approved ON public.readings_1m
  FOR SELECT TO authenticated
  USING (private.is_approved_member(device_id));

CREATE POLICY relay_commands_select_approved ON public.relay_commands
  FOR SELECT TO authenticated
  USING (private.is_approved_member(device_id));

-- ----------------------------------------------------------------------------
-- PART B: PRIVILEGE HARDENING & TABLE REVOKES
-- ----------------------------------------------------------------------------

-- Revoke ALL on all public tables from anon
REVOKE ALL ON TABLE
  public.profiles,
  public.devices,
  public.device_secrets,
  public.device_members,
  public.readings_raw,
  public.readings_1m,
  public.relay_commands
FROM anon;

-- Revoke ALL on device_secrets from authenticated (completely secret from all client roles)
REVOKE ALL ON TABLE public.device_secrets FROM authenticated;

-- Revoke write actions on public tables from authenticated
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE
  public.devices,
  public.device_members,
  public.readings_raw,
  public.readings_1m,
  public.relay_commands,
  public.profiles
FROM authenticated;

-- Grant column-level UPDATE on profiles for full_name only
GRANT UPDATE (full_name) ON public.profiles TO authenticated;

-- Simplify profiles_update_own now that column-level privileges protect is_admin
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Revoke execute on rollup worker (run exclusively by pg_cron as postgres / superuser)
REVOKE EXECUTE ON FUNCTION public.rollup_and_purge_readings() FROM PUBLIC, anon, authenticated;

-- Revoke get_history from public and anon, keep for authenticated
REVOKE EXECUTE ON FUNCTION public.get_history(text, timestamptz, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_history(text, timestamptz, timestamptz, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- PART C: FUNCTION IMPROVEMENTS & ADMINISTRATIVE RPCs
-- ----------------------------------------------------------------------------

-- 1. get_history range guard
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
DECLARE
  v_range interval;
BEGIN
  IF p_from >= p_to THEN
    RAISE EXCEPTION 'Invalid time range: p_from (%) must be strictly before p_to (%).', p_from, p_to;
  END IF;

  v_range := p_to - p_from;

  IF p_bucket = '1m' THEN
    IF v_range > interval '3 days' THEN
      RAISE EXCEPTION 'Range too large for 1m bucket: requested % exceeds max allowed 3 days.', v_range;
    END IF;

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
    IF v_range > interval '14 days' THEN
      RAISE EXCEPTION 'Range too large for 5m bucket: requested % exceeds max allowed 14 days.', v_range;
    END IF;

    RETURN QUERY
    SELECT
      date_bin(interval '5 minutes', r.bucket, timestamptz '2000-01-01 00:00:00+00'),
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
    GROUP BY 1
    ORDER BY 1 ASC;

  ELSIF p_bucket = '1h' THEN
    IF v_range > interval '90 days' THEN
      RAISE EXCEPTION 'Range too large for 1h bucket: requested % exceeds max allowed 90 days.', v_range;
    END IF;

    RETURN QUERY
    SELECT
      date_bin(interval '1 hour', r.bucket, timestamptz '2000-01-01 00:00:00+00'),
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
    GROUP BY 1
    ORDER BY 1 ASC;

  ELSIF p_bucket = '1d' THEN
    RETURN QUERY
    SELECT
      date_trunc('day', r.bucket),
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
    GROUP BY 1
    ORDER BY 1 ASC;

  ELSE
    RAISE EXCEPTION 'Invalid bucket: %. Supported values are 1m, 5m, 1h, 1d.', p_bucket;
  END IF;
END;
$$;

-- 2. Update join_device: check rejected status
CREATE OR REPLACE FUNCTION public.join_device(p_user uuid, p_device text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dev record;
  v_existing_status text;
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

  -- 2. Check if user already has a membership or application
  SELECT status INTO v_existing_status
  FROM public.device_members
  WHERE device_id = p_device AND user_id = p_user;

  IF FOUND THEN
    IF v_existing_status = 'rejected' THEN
      RETURN 'REJECTED';
    ELSE
      RETURN 'ALREADY_MEMBER';
    END IF;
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

REVOKE ALL ON FUNCTION public.join_device(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_device(uuid, text) TO service_role;

-- 3. Updated approve_member with row-locking
CREATE OR REPLACE FUNCTION public.approve_member(p_owner uuid, p_device text, p_user uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dev_max_members int;
  v_approved_count int;
  v_member_status text;
BEGIN
  -- 1. Row-level lock on device and get max_members
  SELECT max_members INTO v_dev_max_members
  FROM public.devices
  WHERE id = p_device
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'NOT_FOUND';
  END IF;

  -- 2. Caller must be the recorded approved owner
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

  IF v_approved_count >= v_dev_max_members THEN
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

REVOKE ALL ON FUNCTION public.approve_member(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_member(uuid, text, uuid) TO service_role;

-- 4. reject_member (fixed runtime bare SELECT)
CREATE OR REPLACE FUNCTION public.reject_member(p_owner uuid, p_device text, p_user uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member_status text;
BEGIN
  -- 1. Lock device row
  PERFORM 1 FROM public.devices WHERE id = p_device FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'NOT_FOUND';
  END IF;

  -- 2. Verify caller is approved owner
  IF NOT EXISTS (
    SELECT 1 FROM public.device_members
    WHERE device_id = p_device
      AND user_id = p_owner
      AND role = 'owner'
      AND status = 'approved'
  ) THEN
    RETURN 'NOT_OWNER';
  END IF;

  -- 3. Prevent owner from rejecting themselves
  IF p_user = p_owner THEN
    RETURN 'CANNOT_REJECT_OWNER';
  END IF;

  -- 4. Target user must be currently in 'pending' status
  SELECT status INTO v_member_status
  FROM public.device_members
  WHERE device_id = p_device AND user_id = p_user
  FOR UPDATE;

  IF NOT FOUND OR v_member_status <> 'pending' THEN
    RETURN 'NOT_FOUND';
  END IF;

  -- 5. Update to rejected
  UPDATE public.device_members
  SET status = 'rejected',
      decided_at = now(),
      decided_by = p_owner
  WHERE device_id = p_device AND user_id = p_user;

  RETURN 'REJECTED';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_member(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reject_member(uuid, text, uuid) TO service_role;

-- 5. remove_member (fixed PERFORM pattern)
CREATE OR REPLACE FUNCTION public.remove_member(p_owner uuid, p_device text, p_user uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 1. Lock device row
  PERFORM 1 FROM public.devices WHERE id = p_device FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'NOT_FOUND';
  END IF;

  -- 2. Verify caller is approved owner
  IF NOT EXISTS (
    SELECT 1 FROM public.device_members
    WHERE device_id = p_device
      AND user_id = p_owner
      AND role = 'owner'
      AND status = 'approved'
  ) THEN
    RETURN 'NOT_OWNER';
  END IF;

  -- 3. Owner cannot remove themselves
  IF p_user = p_owner THEN
    RETURN 'CANNOT_REMOVE_OWNER';
  END IF;

  -- 4. Verify member exists
  IF NOT EXISTS (
    SELECT 1 FROM public.device_members
    WHERE device_id = p_device AND user_id = p_user
  ) THEN
    RETURN 'NOT_FOUND';
  END IF;

  -- 5. Delete member
  DELETE FROM public.device_members
  WHERE device_id = p_device AND user_id = p_user;

  RETURN 'REMOVED';
END;
$$;

REVOKE ALL ON FUNCTION public.remove_member(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_member(uuid, text, uuid) TO service_role;

-- 6. set_max_members (fixed PERFORM pattern)
CREATE OR REPLACE FUNCTION public.set_max_members(p_device text, p_max int)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_approved_count int;
BEGIN
  IF p_max < 1 THEN
    RETURN 'INVALID_MAX';
  END IF;

  -- 1. Lock device row
  PERFORM 1 FROM public.devices WHERE id = p_device FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'DEVICE_UNKNOWN';
  END IF;

  -- 2. Check approved member count
  SELECT count(*) INTO v_approved_count
  FROM public.device_members
  WHERE device_id = p_device AND status = 'approved';

  IF p_max < v_approved_count THEN
    RETURN 'BELOW_CURRENT_MEMBERS';
  END IF;

  -- 3. Update device
  UPDATE public.devices
  SET max_members = p_max,
      updated_at = now()
  WHERE id = p_device;

  RETURN 'UPDATED';
END;
$$;

REVOKE ALL ON FUNCTION public.set_max_members(text, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_max_members(text, int) TO service_role;

-- 7. rollup_and_purge_readings (quoted "current")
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
    round(avg(r."current"), 3), min(r."current"), max(r."current"),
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

REVOKE ALL ON FUNCTION public.rollup_and_purge_readings() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- PART D: ELECTRICAL VALUE CONSTRAINTS ON READINGS_RAW (QUOTED KEYWORDS)
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_readings_raw_reactive_power') THEN
    ALTER TABLE public.readings_raw
      ADD CONSTRAINT chk_readings_raw_reactive_power
      CHECK (reactive_power >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_readings_raw_power_factor') THEN
    ALTER TABLE public.readings_raw
      ADD CONSTRAINT chk_readings_raw_power_factor
      CHECK (power_factor >= 0 AND power_factor <= 1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_readings_raw_voltage') THEN
    ALTER TABLE public.readings_raw
      ADD CONSTRAINT chk_readings_raw_voltage
      CHECK (voltage >= 0 AND voltage <= 320);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_readings_raw_current') THEN
    ALTER TABLE public.readings_raw
      ADD CONSTRAINT chk_readings_raw_current
      CHECK ("current" >= 0 AND "current" <= 20);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_readings_raw_frequency') THEN
    ALTER TABLE public.readings_raw
      ADD CONSTRAINT chk_readings_raw_frequency
      CHECK (frequency >= 40 AND frequency <= 70);
  END IF;
END $$;
