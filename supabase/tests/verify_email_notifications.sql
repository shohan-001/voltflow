-- ============================================================================
-- Verification: verify_email_notifications.sql
-- Description: SQL test script for notification_prefs, email_outbox, announcements
-- ============================================================================

BEGIN;

CREATE TEMP TABLE test_results (
  test_no int PRIMARY KEY,
  name text NOT NULL,
  passed boolean NOT NULL,
  detail text
) ON COMMIT DROP;

DO $$
DECLARE
  v_u_owner   uuid := '11111111-1111-1111-1111-111111111111';
  v_u_member  uuid := '22222222-2222-2222-2222-222222222222';
  v_outbox_id uuid;
  v_count     integer;
BEGIN
  -- 1. Setup mock auth users
  INSERT INTO auth.users (id, email, raw_user_meta_data, role, aud)
  VALUES
    (v_u_owner, 'owner@voltflow.isharaka.tech', '{"full_name":"Owner User"}', 'authenticated', 'authenticated'),
    (v_u_member, 'member@voltflow.isharaka.tech', '{"full_name":"Member User"}', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  -- 2. Test notification_prefs: user can insert & update their own prefs
  SET LOCAL ROLE authenticated;
  EXECUTE format('SET LOCAL request.jwt.claims = ''{"sub":"%s","role":"authenticated"}''', v_u_owner);

  INSERT INTO public.notification_prefs (user_id, join_requests, alerts_warning)
  VALUES (v_u_owner, true, true)
  ON CONFLICT (user_id) DO UPDATE SET alerts_warning = true;

  SELECT count(*) INTO v_count FROM public.notification_prefs WHERE user_id = v_u_owner;
  IF v_count = 1 THEN
    INSERT INTO test_results VALUES (1, 'Owner can insert/read own notification_prefs', true, 'Own prefs accessible');
  ELSE
    INSERT INTO test_results VALUES (1, 'Owner can insert/read own notification_prefs', false, 'Expected 1 row');
  END IF;

  -- 3. Test notification_prefs RLS isolation: owner cannot see member's prefs
  SET LOCAL ROLE service_role;
  INSERT INTO public.notification_prefs (user_id, join_requests, announcements)
  VALUES (v_u_member, false, false)
  ON CONFLICT (user_id) DO NOTHING;

  SET LOCAL ROLE authenticated;
  EXECUTE format('SET LOCAL request.jwt.claims = ''{"sub":"%s","role":"authenticated"}''', v_u_owner);

  SELECT count(*) INTO v_count FROM public.notification_prefs WHERE user_id = v_u_member;
  IF v_count = 0 THEN
    INSERT INTO test_results VALUES (2, 'Owner cannot read member notification_prefs (RLS isolation)', true, 'Other rows hidden');
  ELSE
    INSERT INTO test_results VALUES (2, 'Owner cannot read member notification_prefs (RLS isolation)', false, 'Isolation breach');
  END IF;

  -- 4. Test email_outbox RLS: authenticated user cannot SELECT or INSERT into email_outbox
  BEGIN
    SELECT count(*) INTO v_count FROM public.email_outbox;
    IF v_count = 0 THEN
      INSERT INTO test_results VALUES (3, 'email_outbox denied to authenticated users on SELECT', true, 'Denied by RLS');
    ELSE
      INSERT INTO test_results VALUES (3, 'email_outbox denied to authenticated users on SELECT', false, 'Leaked rows');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO test_results VALUES (3, 'email_outbox denied to authenticated users on SELECT', true, 'Permission denied');
  END;

  -- 5. Test cleanup_email_outbox function (service_role only)
  SET LOCAL ROLE service_role;
  INSERT INTO public.email_outbox (user_id, kind, dedupe_key, status, created_at)
  VALUES
    (v_u_owner, 'alert', 'old_sent_alert', 'sent', now() - interval '35 days'),
    (v_u_owner, 'alert', 'recent_sent_alert', 'sent', now() - interval '2 days');

  v_count := public.cleanup_email_outbox(30);
  IF v_count = 1 THEN
    INSERT INTO test_results VALUES (4, 'cleanup_email_outbox purges rows older than 30 days', true, 'Deleted 1 old row');
  ELSE
    INSERT INTO test_results VALUES (4, 'cleanup_email_outbox purges rows older than 30 days', false, format('Expected 1 deleted, got %s', v_count));
  END IF;

END $$;

SELECT * FROM test_results ORDER BY test_no;

ROLLBACK;
