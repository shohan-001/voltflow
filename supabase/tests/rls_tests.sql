-- ============================================================================
-- VoltFlow Supabase RLS, Privilege Hardening & RPC Verification Test Suite
-- ============================================================================
-- Architecture: Plain PostgreSQL + Supabase Auth
--
-- This script runs inside a single transaction and issues ROLLBACK at the end,
-- ensuring zero side-effects on the database.
-- Results are captured into a temporary table `test_results` and returned as
-- structured result sets at the end of the test run.
--
-- RACE SAFETY ANALYSIS:
-- 1. join_device(p_user, p_device):
--    - Issues `SELECT id, owner_id, max_members FROM public.devices WHERE id = p_device FOR UPDATE;`
--    - The exclusive row-level write lock serializes concurrent claims.
--    - When two users concurrently claim an unclaimed device:
--      Transaction 1 locks the row, sees owner_id IS NULL, assigns ownership, and commits.
--      Transaction 2 waits on the row lock; when unblocked, it re-reads owner_id IS NOT NULL,
--      and branches cleanly to the pending queue path.
--    - Pending queue limit check (max 10) runs under the same row lock, preventing race overflows.
--
-- 2. approve_member(p_owner, p_device, p_user):
--    - Issues `SELECT max_members FROM public.devices WHERE id = p_device FOR UPDATE;`
--    - Serializes approval transactions on the device row. The check `count(approved) >= max_members`
--      is atomic and cannot interleave; concurrent approvals are strictly serialized.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- Create Results Capture Table
-- ----------------------------------------------------------------------------
CREATE TEMP TABLE test_results (
  test_no int PRIMARY KEY,
  name text NOT NULL,
  passed boolean NOT NULL,
  detail text
) ON COMMIT DROP;

GRANT ALL ON test_results TO authenticated, anon;

-- ----------------------------------------------------------------------------
-- Setup Mock Data within Test Transaction
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_u_owner     uuid := '11111111-1111-1111-1111-111111111111';
  v_u_approved  uuid := '22222222-2222-2222-2222-222222222222';
  v_u_pending   uuid := '33333333-3333-3333-3333-333333333333';
  v_u_rejected  uuid := '44444444-4444-4444-4444-444444444444';
  v_u_outsider  uuid := '55555555-5555-5555-5555-555555555555';
BEGIN
  -- Insert mock auth users
  INSERT INTO auth.users (id, email, raw_user_meta_data, role, aud)
  VALUES
    (v_u_owner, 'owner@smartmeter.lk', '{"full_name":"Kasun Perera (Owner)"}', 'authenticated', 'authenticated'),
    (v_u_approved, 'approved@smartmeter.lk', '{"full_name":"Nimal Silva (Approved)"}', 'authenticated', 'authenticated'),
    (v_u_pending, 'pending@smartmeter.lk', '{"full_name":"Kamal Fernando (Pending)"}', 'authenticated', 'authenticated'),
    (v_u_rejected, 'rejected@smartmeter.lk', '{"full_name":"Ruwan Dias (Rejected)"}', 'authenticated', 'authenticated'),
    (v_u_outsider, 'outsider@smartmeter.lk', '{"full_name":"Sunil Jay (Outsider)"}', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  -- Ensure profiles exist
  INSERT INTO public.profiles (id, full_name, is_admin)
  VALUES
    (v_u_owner, 'Kasun Perera (Owner)', false),
    (v_u_approved, 'Nimal Silva (Approved)', false),
    (v_u_pending, 'Kamal Fernando (Pending)', false),
    (v_u_rejected, 'Ruwan Dias (Rejected)', false),
    (v_u_outsider, 'Sunil Jay (Outsider)', false)
  ON CONFLICT (id) DO NOTHING;

  -- Create primary test device (max_members = 5)
  INSERT INTO public.devices (
    id, name, location_tag, tariff_per_kwh_lkr, max_members, owner_id, claimed_at, online, relay_state
  ) VALUES (
    'a0b765000001', 'Test Lab Socket', 'Main Bench', 42.00, 5,
    v_u_owner, now(), true, 'ON'
  ) ON CONFLICT (id) DO UPDATE SET
    owner_id = v_u_owner,
    max_members = 5;

  -- Insert secret claim code hash
  INSERT INTO public.device_secrets (device_id, claim_code_hash)
  VALUES ('a0b765000001', 'sha256$mockhash$1234567890abcdef')
  ON CONFLICT (device_id) DO NOTHING;

  -- Setup initial memberships
  INSERT INTO public.device_members (device_id, user_id, role, status, requested_at, decided_at, decided_by)
  VALUES
    ('a0b765000001', v_u_owner, 'owner', 'approved', now(), now(), v_u_owner),
    ('a0b765000001', v_u_approved, 'member', 'approved', now(), now(), v_u_owner),
    ('a0b765000001', v_u_pending, 'member', 'pending', now(), null, null),
    ('a0b765000001', v_u_rejected, 'member', 'rejected', now(), now(), v_u_owner)
  ON CONFLICT (device_id, user_id) DO UPDATE SET
    role = EXCLUDED.role,
    status = EXCLUDED.status;

  -- Insert telemetry reading
  INSERT INTO public.readings_raw (
    device_id, received_at, seq, voltage, current, frequency,
    active_power, apparent_power, reactive_power, power_factor,
    active_energy, reactive_energy, relay
  ) VALUES (
    'a0b765000001', now(), 1, 230.10, 5.000, 50.00,
    1150.00, 1150.50, 33.91, 0.999,
    10.5000, 0.1200, 'ON'
  );

  INSERT INTO public.readings_1m (
    device_id, bucket, voltage_avg, voltage_min, voltage_max,
    current_avg, current_min, current_max,
    active_power_avg, active_power_min, active_power_max,
    apparent_power_avg, reactive_power_avg, power_factor_avg, frequency_avg,
    active_energy_last, reactive_energy_last, sample_count
  ) VALUES (
    'a0b765000001', date_trunc('minute', now()), 230.10, 230.00, 230.20,
    5.000, 4.900, 5.100, 1150.00, 1140.00, 1160.00,
    1150.50, 33.91, 0.999, 50.00, 10.5000, 0.1200, 60
  ) ON CONFLICT (device_id, bucket) DO NOTHING;

  INSERT INTO public.relay_commands (
    id, device_id, requested_by, target, status, created_at
  ) VALUES (
    '99999999-9999-9999-9999-999999999999', 'a0b765000001',
    v_u_owner, 'OFF', 'confirmed', now()
  ) ON CONFLICT (id) DO NOTHING;
END $$;

-- ============================================================================
-- TEST 1: Regression Test — Non-recursive RLS for Approved Member
-- ============================================================================
DO $$
DECLARE
  v_c_dev int;
  v_c_mem int;
  v_c_raw int;
  v_c_1m  int;
  v_c_cmd int;
  v_passed boolean := false;
  v_detail text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_c_dev FROM public.devices WHERE id = 'a0b765000001';
  SELECT count(*) INTO v_c_mem FROM public.device_members WHERE device_id = 'a0b765000001';
  SELECT count(*) INTO v_c_raw FROM public.readings_raw WHERE device_id = 'a0b765000001';
  SELECT count(*) INTO v_c_1m  FROM public.readings_1m WHERE device_id = 'a0b765000001';
  SELECT count(*) INTO v_c_cmd FROM public.relay_commands WHERE device_id = 'a0b765000001';

  RESET ROLE;

  IF v_c_dev = 1 AND v_c_mem = 1 AND v_c_raw = 1 AND v_c_1m = 1 AND v_c_cmd = 1 THEN
    v_passed := true;
    v_detail := 'All 5 tables read without recursion error; exactly 1 authorized row returned for each.';
  ELSE
    v_detail := format('Counts: dev=%s, mem=%s, raw=%s, 1m=%s, cmd=%s', v_c_dev, v_c_mem, v_c_raw, v_c_1m, v_c_cmd);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (1, 'Non-recursive RLS for approved member', v_passed, v_detail);
  RAISE NOTICE 'Test 1: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 2: Zero Rows for Outsiders, Pending Applicants, and Rejected Applicants
-- ============================================================================
DO $$
DECLARE
  v_u_outsider  text := '55555555-5555-5555-5555-555555555555';
  v_u_pending   text := '33333333-3333-3333-3333-333333333333';
  v_u_rejected  text := '44444444-4444-4444-4444-444444444444';
  v_total int := 0;
  v_c int;
  v_passed boolean := false;
  v_detail text;
BEGIN
  -- 1. Outsider
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_u_outsider, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_c FROM public.devices WHERE id = 'a0b765000001'; v_total := v_total + v_c;
  SELECT count(*) INTO v_c FROM public.readings_raw WHERE device_id = 'a0b765000001'; v_total := v_total + v_c;
  SELECT count(*) INTO v_c FROM public.readings_1m WHERE device_id = 'a0b765000001'; v_total := v_total + v_c;
  SELECT count(*) INTO v_c FROM public.relay_commands WHERE device_id = 'a0b765000001'; v_total := v_total + v_c;

  -- 2. Pending Applicant
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_u_pending, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_c FROM public.devices WHERE id = 'a0b765000001'; v_total := v_total + v_c;
  SELECT count(*) INTO v_c FROM public.readings_raw WHERE device_id = 'a0b765000001'; v_total := v_total + v_c;
  SELECT count(*) INTO v_c FROM public.readings_1m WHERE device_id = 'a0b765000001'; v_total := v_total + v_c;

  -- 3. Rejected Applicant
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_u_rejected, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_c FROM public.devices WHERE id = 'a0b765000001'; v_total := v_total + v_c;
  SELECT count(*) INTO v_c FROM public.readings_raw WHERE device_id = 'a0b765000001'; v_total := v_total + v_c;
  SELECT count(*) INTO v_c FROM public.readings_1m WHERE device_id = 'a0b765000001'; v_total := v_total + v_c;

  RESET ROLE;

  IF v_total = 0 THEN
    v_passed := true;
    v_detail := 'Outsider, pending applicant, and rejected applicant received exactly 0 rows.';
  ELSE
    v_detail := format('Unauthorized query leaked %s rows.', v_total);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (2, 'Zero rows for outsider, pending, and rejected', v_passed, v_detail);
  RAISE NOTICE 'Test 2: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 3: Privilege Hardening — Authenticated Cannot Mutate Tables or Read Secrets
-- ============================================================================
DO $$
DECLARE
  v_denials int := 0;
  v_passed boolean := false;
  v_detail text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
  SET LOCAL ROLE authenticated;

  -- 1. Attempt to read device_secrets (must fail permission denied)
  BEGIN
    PERFORM * FROM public.device_secrets;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denials := v_denials + 1;
  END;

  -- 2. Attempt to INSERT into devices
  BEGIN
    INSERT INTO public.devices (id, name) VALUES ('ffffffffffff', 'Malicious Device');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denials := v_denials + 1;
  END;

  -- 3. Attempt to INSERT into readings_raw
  BEGIN
    INSERT INTO public.readings_raw (device_id, seq, voltage, current, frequency, active_power, apparent_power, reactive_power, power_factor, active_energy, reactive_energy, relay)
    VALUES ('a0b765000001', 99, 230, 1, 50, 230, 230, 0, 1, 0, 0, 'ON');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denials := v_denials + 1;
  END;

  -- 4. Attempt to DELETE from relay_commands
  BEGIN
    DELETE FROM public.relay_commands WHERE device_id = 'a0b765000001';
  EXCEPTION WHEN insufficient_privilege THEN
    v_denials := v_denials + 1;
  END;

  RESET ROLE;

  IF v_denials = 4 THEN
    v_passed := true;
    v_detail := 'All 4 forbidden table operations (read secrets, insert devices, insert readings, delete commands) were denied.';
  ELSE
    v_detail := format('Only %s of 4 forbidden actions were denied.', v_denials);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (3, 'Table mutation & secret read revokes on authenticated', v_passed, v_detail);
  RAISE NOTICE 'Test 3: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 4: Column Grants — Authenticated Cannot Update is_admin or created_at
-- ============================================================================
DO $$
DECLARE
  v_col_denials int := 0;
  v_passed boolean := false;
  v_detail text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
  SET LOCAL ROLE authenticated;

  -- 1. Attempt to UPDATE profiles.is_admin
  BEGIN
    UPDATE public.profiles SET is_admin = true WHERE id = '22222222-2222-2222-2222-222222222222';
  EXCEPTION WHEN insufficient_privilege THEN
    v_col_denials := v_col_denials + 1;
  END;

  -- 2. Attempt to UPDATE profiles.created_at
  BEGIN
    UPDATE public.profiles SET created_at = now() - interval '1 year' WHERE id = '22222222-2222-2222-2222-222222222222';
  EXCEPTION WHEN insufficient_privilege THEN
    v_col_denials := v_col_denials + 1;
  END;

  RESET ROLE;

  IF v_col_denials = 2 THEN
    v_passed := true;
    v_detail := 'Column-level UPDATE restriction prevented tampering with is_admin and created_at.';
  ELSE
    v_detail := format('Only %s of 2 column updates were denied.', v_col_denials);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (4, 'Column privilege restriction on profiles', v_passed, v_detail);
  RAISE NOTICE 'Test 4: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 5: RPC Revokes — Client Roles Cannot Execute Admin/Worker RPCs
-- ============================================================================
DO $$
DECLARE
  v_denials int := 0;
  v_passed boolean := false;
  v_detail text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
  SET LOCAL ROLE authenticated;

  BEGIN PERFORM public.join_device('22222222-2222-2222-2222-222222222222'::uuid, 'a0b765000001'); EXCEPTION WHEN insufficient_privilege THEN v_denials := v_denials + 1; END;
  BEGIN PERFORM public.approve_member('11111111-1111-1111-1111-111111111111'::uuid, 'a0b765000001', '33333333-3333-3333-3333-333333333333'::uuid); EXCEPTION WHEN insufficient_privilege THEN v_denials := v_denials + 1; END;
  BEGIN PERFORM public.reject_member('11111111-1111-1111-1111-111111111111'::uuid, 'a0b765000001', '33333333-3333-3333-3333-333333333333'::uuid); EXCEPTION WHEN insufficient_privilege THEN v_denials := v_denials + 1; END;
  BEGIN PERFORM public.remove_member('11111111-1111-1111-1111-111111111111'::uuid, 'a0b765000001', '22222222-2222-2222-2222-222222222222'::uuid); EXCEPTION WHEN insufficient_privilege THEN v_denials := v_denials + 1; END;
  BEGIN PERFORM public.set_max_members('a0b765000001', 10); EXCEPTION WHEN insufficient_privilege THEN v_denials := v_denials + 1; END;
  BEGIN PERFORM public.rollup_and_purge_readings(); EXCEPTION WHEN insufficient_privilege THEN v_denials := v_denials + 1; END;

  RESET ROLE;

  IF v_denials = 6 THEN
    v_passed := true;
    v_detail := 'All 6 sensitive RPCs (join, approve, reject, remove, set_max, rollup) were revoked from authenticated.';
  ELSE
    v_detail := format('Only %s of 6 RPC execution attempts were denied.', v_denials);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (5, 'RPC execute revokes on client roles', v_passed, v_detail);
  RAISE NOTICE 'Test 5: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 6: join_device Happy Path — First Claimant Becomes OWNER_CREATED
-- ============================================================================
DO $$
DECLARE
  v_new_dev text := 'a0b765000002';
  v_user    uuid := '55555555-5555-5555-5555-555555555555';
  v_res     text;
  v_passed  boolean := false;
  v_detail  text;
BEGIN
  RESET ROLE;

  -- Create unowned device
  INSERT INTO public.devices (id, name, owner_id)
  VALUES (v_new_dev, 'Unclaimed Device', NULL)
  ON CONFLICT (id) DO UPDATE SET owner_id = NULL;

  v_res := public.join_device(v_user, v_new_dev);

  IF v_res = 'OWNER_CREATED' THEN
    v_passed := true;
    v_detail := 'Unclaimed device claim returned OWNER_CREATED and registered approved owner.';
  ELSE
    v_detail := format('join_device returned %s instead of OWNER_CREATED', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (6, 'join_device unclaimed device returns OWNER_CREATED', v_passed, v_detail);
  RAISE NOTICE 'Test 6: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 7: join_device Happy Path — 2nd Applicant Returns PENDING
-- ============================================================================
DO $$
DECLARE
  v_dev     text := 'a0b765000002';
  v_user2   uuid := '66666666-6666-6666-6666-666666666666';
  v_res     text;
  v_passed  boolean := false;
  v_detail  text;
BEGIN
  RESET ROLE;

  INSERT INTO auth.users (id, email, aud, role)
  VALUES (v_user2, 'applicant2@test.lk', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  v_res := public.join_device(v_user2, v_dev);

  IF v_res = 'PENDING' THEN
    v_passed := true;
    v_detail := 'Claimant on owned device was successfully queued as PENDING.';
  ELSE
    v_detail := format('join_device returned %s instead of PENDING', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (7, 'join_device owned device returns PENDING', v_passed, v_detail);
  RAISE NOTICE 'Test 7: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 8: join_device Happy Path — Existing Member Returns ALREADY_MEMBER
-- ============================================================================
DO $$
DECLARE
  v_dev     text := 'a0b765000002';
  v_user2   uuid := '66666666-6666-6666-6666-666666666666';
  v_res     text;
  v_passed  boolean := false;
  v_detail  text;
BEGIN
  RESET ROLE;

  v_res := public.join_device(v_user2, v_dev);

  IF v_res = 'ALREADY_MEMBER' THEN
    v_passed := true;
    v_detail := 'Re-application by pending member returned ALREADY_MEMBER.';
  ELSE
    v_detail := format('join_device returned %s instead of ALREADY_MEMBER', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (8, 'join_device re-application returns ALREADY_MEMBER', v_passed, v_detail);
  RAISE NOTICE 'Test 8: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 9: join_device Happy Path — Rejected Applicant Returns REJECTED
-- ============================================================================
DO $$
DECLARE
  v_dev     text := 'a0b765000001';
  v_u_rej   uuid := '44444444-4444-4444-4444-444444444444';
  v_res     text;
  v_passed  boolean := false;
  v_detail  text;
BEGIN
  RESET ROLE;

  v_res := public.join_device(v_u_rej, v_dev);

  IF v_res = 'REJECTED' THEN
    v_passed := true;
    v_detail := 'Application by previously rejected user returned REJECTED.';
  ELSE
    v_detail := format('join_device returned %s instead of REJECTED', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (9, 'join_device rejected applicant returns REJECTED', v_passed, v_detail);
  RAISE NOTICE 'Test 9: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 10: join_device Queue Cap — 11th Pending Request Returns PENDING_LIMIT_REACHED
-- ============================================================================
DO $$
DECLARE
  v_dev text := 'a0b765000003';
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_res text;
  v_idx int;
  v_user uuid;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  -- Create fresh device
  INSERT INTO public.devices (id, name, owner_id)
  VALUES (v_dev, 'Queue Limit Test Outlet', v_owner)
  ON CONFLICT (id) DO UPDATE SET owner_id = v_owner;

  -- Insert 10 pending applicants
  FOR v_idx IN 1..10 LOOP
    v_user := ('00000000-0000-0000-0000-' || lpad(v_idx::text, 12, '0'))::uuid;
    INSERT INTO auth.users (id, email, aud, role) VALUES (v_user, format('queue%s@test.lk', v_idx), 'authenticated', 'authenticated') ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.device_members (device_id, user_id, role, status) VALUES (v_dev, v_user, 'member', 'pending') ON CONFLICT (device_id, user_id) DO NOTHING;
  END LOOP;

  -- Attempt 11th pending applicant
  v_user := '00000000-0000-0000-0000-000000000011'::uuid;
  INSERT INTO auth.users (id, email, aud, role) VALUES (v_user, 'queue11@test.lk', 'authenticated', 'authenticated') ON CONFLICT (id) DO NOTHING;

  v_res := public.join_device(v_user, v_dev);

  IF v_res = 'PENDING_LIMIT_REACHED' THEN
    v_passed := true;
    v_detail := '11th pending request was rejected with PENDING_LIMIT_REACHED.';
  ELSE
    v_detail := format('11th applicant returned %s instead of PENDING_LIMIT_REACHED', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (10, 'join_device 11th pending applicant returns PENDING_LIMIT_REACHED', v_passed, v_detail);
  RAISE NOTICE 'Test 10: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 11: approve_member Happy Path — Owner Approves Returns APPROVED
-- ============================================================================
DO $$
DECLARE
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_dev   text := 'a0b765000001';
  v_u_pending uuid := '33333333-3333-3333-3333-333333333333';
  v_res   text;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  v_res := public.approve_member(v_owner, v_dev, v_u_pending);

  IF v_res = 'APPROVED' THEN
    v_passed := true;
    v_detail := 'Owner approved pending member successfully; returned APPROVED.';
  ELSE
    v_detail := format('approve_member returned %s instead of APPROVED', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (11, 'approve_member owner approval returns APPROVED', v_passed, v_detail);
  RAISE NOTICE 'Test 11: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 12: approve_member Cap Enforcement — Exceeding max_members Returns CAP_REACHED
-- ============================================================================
DO $$
DECLARE
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_dev   text := 'a0b765000001';
  v_u4    uuid := '70000000-0000-0000-0000-000000000004';
  v_u5    uuid := '70000000-0000-0000-0000-000000000005';
  v_u6    uuid := '70000000-0000-0000-0000-000000000006';
  v_res   text;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  -- Create extra candidates
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (v_u4, 'cap4@test.lk', 'authenticated', 'authenticated'),
    (v_u5, 'cap5@test.lk', 'authenticated', 'authenticated'),
    (v_u6, 'cap6@test.lk', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  -- Currently approved: owner (1), member 2 (2), member 3 (3).
  -- Approve 4th member
  INSERT INTO public.device_members (device_id, user_id, role, status) VALUES (v_dev, v_u4, 'member', 'pending');
  PERFORM public.approve_member(v_owner, v_dev, v_u4);

  -- Approve 5th member -> total = 5 (equals max_members=5)
  INSERT INTO public.device_members (device_id, user_id, role, status) VALUES (v_dev, v_u5, 'member', 'pending');
  PERFORM public.approve_member(v_owner, v_dev, v_u5);

  -- Attempt 6th member approval -> must fail with CAP_REACHED
  INSERT INTO public.device_members (device_id, user_id, role, status) VALUES (v_dev, v_u6, 'member', 'pending');
  v_res := public.approve_member(v_owner, v_dev, v_u6);

  IF v_res = 'CAP_REACHED' THEN
    v_passed := true;
    v_detail := '6th member approval returned CAP_REACHED when device had 5 approved members.';
  ELSE
    v_detail := format('6th member approval returned %s instead of CAP_REACHED', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (12, 'approve_member beyond capacity returns CAP_REACHED', v_passed, v_detail);
  RAISE NOTICE 'Test 12: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 13: reject_member Happy Path — Owner Rejects Pending User
-- ============================================================================
DO $$
DECLARE
  v_owner uuid := '11111111-1111-1111-1111-111111111111';
  v_dev   text := 'a0b765000001';
  v_cand  uuid := '70000000-0000-0000-0000-000000000006';
  v_res   text;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  v_res := public.reject_member(v_owner, v_dev, v_cand);

  IF v_res = 'REJECTED' THEN
    v_passed := true;
    v_detail := 'Owner successfully rejected pending applicant; returned REJECTED.';
  ELSE
    v_detail := format('reject_member returned %s instead of REJECTED', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (13, 'reject_member owner rejection returns REJECTED', v_passed, v_detail);
  RAISE NOTICE 'Test 13: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 14: reject_member Guards — NOT_OWNER and CANNOT_REJECT_OWNER
-- ============================================================================
DO $$
DECLARE
  v_owner    uuid := '11111111-1111-1111-1111-111111111111';
  v_impostor uuid := '22222222-2222-2222-2222-222222222222';
  v_dev      text := 'a0b765000001';
  v_res1     text;
  v_res2     text;
  v_passed   boolean := false;
  v_detail   text;
BEGIN
  RESET ROLE;

  v_res1 := public.reject_member(v_impostor, v_dev, '70000000-0000-0000-0000-000000000006'::uuid);
  v_res2 := public.reject_member(v_owner, v_dev, v_owner);

  IF v_res1 = 'NOT_OWNER' AND v_res2 = 'CANNOT_REJECT_OWNER' THEN
    v_passed := true;
    v_detail := 'reject_member returned NOT_OWNER for non-owner and CANNOT_REJECT_OWNER when rejecting self.';
  ELSE
    v_detail := format('Results: impostor=%s, self=%s', v_res1, v_res2);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (14, 'reject_member guards (NOT_OWNER, CANNOT_REJECT_OWNER)', v_passed, v_detail);
  RAISE NOTICE 'Test 14: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 15: remove_member Happy Path — Owner Removes Member Returns REMOVED
-- ============================================================================
DO $$
DECLARE
  v_owner  uuid := '11111111-1111-1111-1111-111111111111';
  v_dev    text := 'a0b765000001';
  v_target uuid := '70000000-0000-0000-0000-000000000005';
  v_res    text;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  v_res := public.remove_member(v_owner, v_dev, v_target);

  IF v_res = 'REMOVED' THEN
    v_passed := true;
    v_detail := 'Owner successfully removed member; returned REMOVED.';
  ELSE
    v_detail := format('remove_member returned %s instead of REMOVED', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (15, 'remove_member owner removal returns REMOVED', v_passed, v_detail);
  RAISE NOTICE 'Test 15: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 16: remove_member Guards — NOT_OWNER and CANNOT_REMOVE_OWNER
-- ============================================================================
DO $$
DECLARE
  v_owner    uuid := '11111111-1111-1111-1111-111111111111';
  v_impostor uuid := '22222222-2222-2222-2222-222222222222';
  v_dev      text := 'a0b765000001';
  v_res1     text;
  v_res2     text;
  v_passed   boolean := false;
  v_detail   text;
BEGIN
  RESET ROLE;

  v_res1 := public.remove_member(v_impostor, v_dev, '70000000-0000-0000-0000-000000000004'::uuid);
  v_res2 := public.remove_member(v_owner, v_dev, v_owner);

  IF v_res1 = 'NOT_OWNER' AND v_res2 = 'CANNOT_REMOVE_OWNER' THEN
    v_passed := true;
    v_detail := 'remove_member returned NOT_OWNER for non-owner and CANNOT_REMOVE_OWNER when removing self.';
  ELSE
    v_detail := format('Results: impostor=%s, self=%s', v_res1, v_res2);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (16, 'remove_member guards (NOT_OWNER, CANNOT_REMOVE_OWNER)', v_passed, v_detail);
  RAISE NOTICE 'Test 16: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 17: set_max_members Happy Path — Setting Higher Limit Returns UPDATED
-- ============================================================================
DO $$
DECLARE
  v_dev    text := 'a0b765000001';
  v_res    text;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  v_res := public.set_max_members(v_dev, 10);

  IF v_res = 'UPDATED' THEN
    v_passed := true;
    v_detail := 'set_max_members(10) returned UPDATED.';
  ELSE
    v_detail := format('set_max_members returned %s instead of UPDATED', v_res);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (17, 'set_max_members valid limit returns UPDATED', v_passed, v_detail);
  RAISE NOTICE 'Test 17: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 18: set_max_members Guards — BELOW_CURRENT_MEMBERS and INVALID_MAX
-- ============================================================================
DO $$
DECLARE
  v_dev    text := 'a0b765000001';
  v_res1   text;
  v_res2   text;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  -- Device currently has 4 approved members (owner + members 2, 3, 4).
  -- Attempting cap = 3 must return BELOW_CURRENT_MEMBERS
  v_res1 := public.set_max_members(v_dev, 3);
  -- Attempting cap = 0 must return INVALID_MAX
  v_res2 := public.set_max_members(v_dev, 0);

  IF v_res1 = 'BELOW_CURRENT_MEMBERS' AND v_res2 = 'INVALID_MAX' THEN
    v_passed := true;
    v_detail := 'set_max_members returned BELOW_CURRENT_MEMBERS and INVALID_MAX correctly.';
  ELSE
    v_detail := format('Results: below=%s, invalid=%s', v_res1, v_res2);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (18, 'set_max_members guards (BELOW_CURRENT_MEMBERS, INVALID_MAX)', v_passed, v_detail);
  RAISE NOTICE 'Test 18: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 19: rollup_and_purge_readings Execution & Retention
-- ============================================================================
DO $$
DECLARE
  v_dev     text := 'a0b765000004';
  v_owner   uuid := '11111111-1111-1111-1111-111111111111';
  v_m_time  timestamptz := date_trunc('minute', now() - interval '3 minutes');
  v_count_1m int;
  v_sample_count int;
  v_last_active numeric;
  v_last_reactive numeric;
  v_purged_count int;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  -- Setup device for rollup test
  INSERT INTO public.devices (id, name, owner_id)
  VALUES (v_dev, 'Rollup Test Socket', v_owner)
  ON CONFLICT (id) DO UPDATE SET owner_id = v_owner;

  -- Insert 3 raw telemetry rows within minute v_m_time with monotonically increasing energy
  INSERT INTO public.readings_raw (
    device_id, received_at, seq, voltage, current, frequency,
    active_power, apparent_power, reactive_power, power_factor,
    active_energy, reactive_energy, relay
  ) VALUES
    (v_dev, v_m_time + interval '5 seconds',  101, 230.00, 5.0, 50.0, 1150.0, 1150.0, 0.0, 1.0, 10.1000, 0.1000, 'ON'),
    (v_dev, v_m_time + interval '20 seconds', 102, 230.20, 5.1, 50.0, 1174.0, 1174.0, 0.0, 1.0, 10.2000, 0.2000, 'ON'),
    (v_dev, v_m_time + interval '45 seconds', 103, 230.40, 5.2, 50.0, 1198.0, 1198.0, 0.0, 1.0, 10.3000, 0.3000, 'ON');

  -- Insert an old raw row older than 72 hours (must be purged)
  INSERT INTO public.readings_raw (
    device_id, received_at, seq, voltage, current, frequency,
    active_power, apparent_power, reactive_power, power_factor,
    active_energy, reactive_energy, relay
  ) VALUES
    (v_dev, now() - interval '80 hours', 50, 230.00, 5.0, 50.0, 1150.0, 1150.0, 0.0, 1.0, 5.0000, 0.0500, 'ON');

  -- Execute rollup worker as postgres
  PERFORM public.rollup_and_purge_readings();

  -- Verify readings_1m row
  SELECT sample_count, active_energy_last, reactive_energy_last
  INTO v_sample_count, v_last_active, v_last_reactive
  FROM public.readings_1m
  WHERE device_id = v_dev AND bucket = v_m_time;

  -- Check if 80-hour-old row was purged
  SELECT count(*) INTO v_purged_count
  FROM public.readings_raw
  WHERE device_id = v_dev AND received_at < now() - interval '72 hours';

  IF v_sample_count = 3 AND v_last_active = 10.3000 AND v_last_reactive = 0.3000 AND v_purged_count = 0 THEN
    v_passed := true;
    v_detail := format('Rollup generated sample_count=3, last_active=%s, last_reactive=%s, purged old rows (remaining=%s).',
      v_last_active, v_last_reactive, v_purged_count);
  ELSE
    v_detail := format('sample_count=%s, active_last=%s, reactive_last=%s, old_rows_remaining=%s',
      v_sample_count, v_last_active, v_last_reactive, v_purged_count);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (19, 'rollup_and_purge_readings aggregates and purges', v_passed, v_detail);
  RAISE NOTICE 'Test 19: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 20: get_history Range Guards
-- ============================================================================
DO $$
DECLARE
  v_err_count int := 0;
  v_passed boolean := false;
  v_detail text;
BEGIN
  RESET ROLE;

  -- 1. Inverted time range
  BEGIN
    PERFORM * FROM public.get_history('a0b765000001', now(), now() - interval '1 hour', '1m');
  EXCEPTION WHEN OTHERS THEN v_err_count := v_err_count + 1; END;

  -- 2. Range > 3 days on 1m bucket
  BEGIN
    PERFORM * FROM public.get_history('a0b765000001', now() - interval '4 days', now(), '1m');
  EXCEPTION WHEN OTHERS THEN v_err_count := v_err_count + 1; END;

  -- 3. Range > 14 days on 5m bucket
  BEGIN
    PERFORM * FROM public.get_history('a0b765000001', now() - interval '15 days', now(), '5m');
  EXCEPTION WHEN OTHERS THEN v_err_count := v_err_count + 1; END;

  -- 4. Range > 90 days on 1h bucket
  BEGIN
    PERFORM * FROM public.get_history('a0b765000001', now() - interval '95 days', now(), '1h');
  EXCEPTION WHEN OTHERS THEN v_err_count := v_err_count + 1; END;

  IF v_err_count = 4 THEN
    v_passed := true;
    v_detail := 'All 4 range violation queries raised expected guard exceptions.';
  ELSE
    v_detail := format('Only %s of 4 range violations raised exceptions.', v_err_count);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (20, 'get_history time-bucket range validation guards', v_passed, v_detail);
  RAISE NOTICE 'Test 20: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 21: alert_events RLS & Privilege Verification
-- ============================================================================
DO $$
DECLARE
  v_passed boolean := false;
  v_detail text;
  v_dev text := 'a0b765000001';
  v_u_approved uuid := '22222222-2222-2222-2222-222222222222';
  v_u_pending  uuid := '33333333-3333-3333-3333-333333333333';
  v_u_outsider uuid := '55555555-5555-5555-5555-555555555555';
  v_count_outsider int;
  v_count_pending int;
  v_count_approved int;
  v_write_blocked boolean := false;
  v_unique_blocked boolean := false;
BEGIN
  RESET ROLE;

  -- 1. Insert an active alert event as postgres (service role)
  INSERT INTO public.alert_events (
    device_id, kind, severity, started_at, peak_value, threshold, message
  ) VALUES (
    v_dev, 'voltage_sag', 'critical', now(), 198.50, 207.00, 'Voltage sag below 207 V'
  );

  -- 2. Verify outsider sees 0 rows
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_u_outsider::text, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_count_outsider FROM public.alert_events WHERE device_id = v_dev;

  -- 3. Verify pending applicant sees 0 rows
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_u_pending::text, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_count_pending FROM public.alert_events WHERE device_id = v_dev;

  -- 4. Verify approved member sees the device alert event
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_u_approved::text, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_count_approved FROM public.alert_events WHERE device_id = v_dev;

  -- 5. Verify authenticated client cannot insert into alert_events
  BEGIN
    INSERT INTO public.alert_events (device_id, kind, severity, started_at)
    VALUES (v_dev, 'frequency_low', 'warning', now());
  EXCEPTION WHEN OTHERS THEN
    v_write_blocked := true;
  END;

  -- 6. Verify partial unique index blocks duplicate open events for same device & kind
  RESET ROLE;
  BEGIN
    INSERT INTO public.alert_events (device_id, kind, severity, started_at, peak_value, threshold)
    VALUES (v_dev, 'voltage_sag', 'critical', now(), 195.0, 207.00);
  EXCEPTION WHEN unique_violation THEN
    v_unique_blocked := true;
  END;

  IF v_count_outsider = 0 AND v_count_pending = 0 AND v_count_approved = 1 AND v_write_blocked AND v_unique_blocked THEN
    v_passed := true;
    v_detail := 'Outsider and pending see 0; approved member sees 1; client write rejected; duplicate open alert rejected by unique index.';
  ELSE
    v_detail := format('outsider=%s, pending=%s, approved=%s, write_blocked=%s, unique_blocked=%s',
      v_count_outsider, v_count_pending, v_count_approved, v_write_blocked, v_unique_blocked);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (21, 'alert_events RLS, privilege restrictions & partial unique index', v_passed, v_detail);
  RAISE NOTICE 'Test 21: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- TEST 22: purge_old_alert_events 90-day retention
-- ============================================================================
DO $$
DECLARE
  v_passed boolean := false;
  v_detail text;
  v_dev text := 'a0b765000001';
  v_purged_count int;
  v_remaining_count int;
BEGIN
  RESET ROLE;

  -- Insert an alert older than 90 days with closed status
  INSERT INTO public.alert_events (
    device_id, kind, severity, started_at, ended_at, peak_value, threshold
  ) VALUES (
    v_dev, 'voltage_surge', 'critical', now() - interval '95 days', now() - interval '95 days' + interval '10 seconds', 258.0, 253.0
  );

  -- Execute retention purge function
  SELECT public.purge_old_alert_events() INTO v_purged_count;

  -- Check remaining count of events older than 90 days
  SELECT count(*) INTO v_remaining_count
  FROM public.alert_events
  WHERE started_at < now() - interval '90 days';

  IF v_purged_count >= 1 AND v_remaining_count = 0 THEN
    v_passed := true;
    v_detail := format('Purged %s events older than 90 days; remaining old events = %s.', v_purged_count, v_remaining_count);
  ELSE
    v_detail := format('purged=%s, remaining=%s', v_purged_count, v_remaining_count);
  END IF;

  INSERT INTO test_results (test_no, name, passed, detail)
  VALUES (22, 'purge_old_alert_events 90-day retention cleanup', v_passed, v_detail);
  RAISE NOTICE 'Test 22: % (%)', CASE WHEN v_passed THEN 'PASSED' ELSE 'FAILED' END, v_detail;
END $$;

-- ============================================================================
-- FINAL TEST RESULTS (VISIBLE IN SUPABASE DASHBOARD SQL EDITOR)
-- ============================================================================

SELECT test_no, name, passed, detail FROM test_results ORDER BY test_no;

SELECT
  count(*)::int AS total,
  count(*) FILTER (WHERE passed)::int AS passed,
  count(*) FILTER (WHERE NOT passed)::int AS failed
FROM test_results;

-- ----------------------------------------------------------------------------
-- ROLLBACK to preserve pristine database state
-- ----------------------------------------------------------------------------
ROLLBACK;
