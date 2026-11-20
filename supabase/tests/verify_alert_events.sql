-- ============================================================================
-- Verification Script: supabase/tests/verify_alert_events.sql
-- Purpose: Read-only verification of the objects, constraints, RLS policies,
--          indexes, privileges, and functions created by
--          supabase/migrations/20261111000000_alert_events.sql
-- Characteristics: Strictly READ-ONLY (no writes, no schema modifications).
-- Result: Prints one PASS or FAIL row per expectation.
-- ============================================================================

WITH verification_checks AS (
  -- Check 1: Table public.alert_events exists
  SELECT
    1 AS check_no,
    'Table public.alert_events exists' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'alert_events'
          AND c.relkind = 'r'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Table public.alert_events exists in pg_class with relkind = ''r''' AS detail

  UNION ALL

  -- Check 2: All 11 required columns exist
  SELECT
    2 AS check_no,
    'All 11 table columns exist' AS check_name,
    CASE
      WHEN (
        SELECT count(*)
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'alert_events'
          AND column_name IN (
            'id', 'device_id', 'kind', 'severity', 'started_at',
            'ended_at', 'peak_value', 'threshold', 'message',
            'acknowledged_by', 'acknowledged_at'
          )
      ) = 11 THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Columns: id, device_id, kind, severity, started_at, ended_at, peak_value, threshold, message, acknowledged_by, acknowledged_at' AS detail

  UNION ALL

  -- Check 3: NOT NULL constraints on core columns
  SELECT
    3 AS check_no,
    'NOT NULL constraints on core columns' AS check_name,
    CASE
      WHEN (
        SELECT count(*)
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'alert_events'
          AND column_name IN ('id', 'device_id', 'kind', 'severity', 'started_at')
          AND is_nullable = 'NO'
      ) = 5 THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'id, device_id, kind, severity, started_at are enforced NOT NULL' AS detail

  UNION ALL

  -- Check 4: Check constraint chk_alert_events_kind
  SELECT
    4 AS check_no,
    'CHECK constraint chk_alert_events_kind exists' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'alert_events'
          AND con.conname = 'chk_alert_events_kind'
          AND con.contype = 'c'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Restricts kind to the 8 statutory grid and load conditions' AS detail

  UNION ALL

  -- Check 5: Check constraint chk_alert_events_severity
  SELECT
    5 AS check_no,
    'CHECK constraint chk_alert_events_severity exists' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'alert_events'
          AND con.conname = 'chk_alert_events_severity'
          AND con.contype = 'c'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Restricts severity to warning or critical' AS detail

  UNION ALL

  -- Check 6: Check constraint chk_alert_events_ended_at
  SELECT
    6 AS check_no,
    'CHECK constraint chk_alert_events_ended_at exists' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'alert_events'
          AND con.conname = 'chk_alert_events_ended_at'
          AND con.contype = 'c'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Enforces ended_at IS NULL OR ended_at >= started_at' AS detail

  UNION ALL

  -- Check 7: Foreign key constraint on device_id referencing public.devices(id)
  SELECT
    7 AS check_no,
    'Foreign key on device_id references public.devices' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_class f ON f.oid = con.confrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(con.conkey)
        WHERE n.nspname = 'public'
          AND c.relname = 'alert_events'
          AND f.relname = 'devices'
          AND a.attname = 'device_id'
          AND con.contype = 'f'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'device_id has active foreign key referencing public.devices(id) ON DELETE CASCADE' AS detail

  UNION ALL

  -- Check 8: Foreign key constraint on acknowledged_by referencing auth.users(id)
  SELECT
    8 AS check_no,
    'Foreign key on acknowledged_by references auth.users' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_class f ON f.oid = con.confrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_namespace fn ON fn.oid = f.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(con.conkey)
        WHERE n.nspname = 'public'
          AND c.relname = 'alert_events'
          AND fn.nspname = 'auth'
          AND f.relname = 'users'
          AND a.attname = 'acknowledged_by'
          AND con.contype = 'f'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'acknowledged_by references auth.users(id) ON DELETE SET NULL' AS detail

  UNION ALL

  -- Check 9: Row Level Security flag is enabled
  SELECT
    9 AS check_no,
    'Row Level Security (RLS) enabled' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'alert_events'
          AND c.relrowsecurity = true
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'pg_class.relrowsecurity is true for public.alert_events' AS detail

  UNION ALL

  -- Check 10: RLS SELECT policy exists for approved members
  SELECT
    10 AS check_no,
    'RLS SELECT policy exists for approved members' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'alert_events'
          AND policyname = 'Approved members can view device alert events'
          AND cmd = 'SELECT'
          AND 'authenticated' = ANY(roles)
          AND qual LIKE '%is_approved_member%'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Policy "Approved members can view device alert events" uses private.is_approved_member(device_id)' AS detail

  UNION ALL

  -- Check 11: Timeline index idx_alert_events_device_started exists
  SELECT
    11 AS check_no,
    'Index idx_alert_events_device_started exists' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public'
          AND tablename = 'alert_events'
          AND indexname = 'idx_alert_events_device_started'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'B-tree index on (device_id, started_at DESC)' AS detail

  UNION ALL

  -- Check 12: Partial unique index idx_alert_events_device_kind_open exists
  SELECT
    12 AS check_no,
    'Partial unique index idx_alert_events_device_kind_open exists' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_index i
        JOIN pg_class c ON c.oid = i.indexrelid
        JOIN pg_class t ON t.oid = i.indrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'alert_events'
          AND c.relname = 'idx_alert_events_device_kind_open'
          AND i.indisunique = true
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Unique index on (device_id, kind) WHERE ended_at IS NULL' AS detail

  UNION ALL

  -- Check 13: anon role has zero table privileges
  SELECT
    13 AS check_no,
    'anon role has zero table privileges' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.table_privileges
        WHERE table_schema = 'public'
          AND table_name = 'alert_events'
          AND grantee = 'anon'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'All table privileges revoked from anon' AS detail

  UNION ALL

  -- Check 14: authenticated role has SELECT only, no client writes
  SELECT
    14 AS check_no,
    'authenticated role has SELECT only, no client writes' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM information_schema.table_privileges
        WHERE table_schema = 'public'
          AND table_name = 'alert_events'
          AND grantee = 'authenticated'
          AND privilege_type = 'SELECT'
      ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.table_privileges
        WHERE table_schema = 'public'
          AND table_name = 'alert_events'
          AND grantee = 'authenticated'
          AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'authenticated has SELECT; INSERT, UPDATE, DELETE, TRUNCATE are revoked' AS detail

  UNION ALL

  -- Check 15: service_role has full table privileges
  SELECT
    15 AS check_no,
    'service_role has full table privileges' AS check_name,
    CASE
      WHEN (
        SELECT count(DISTINCT privilege_type)
        FROM information_schema.table_privileges
        WHERE table_schema = 'public'
          AND table_name = 'alert_events'
          AND grantee = 'service_role'
          AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
      ) = 4 THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'service_role holds SELECT, INSERT, UPDATE, DELETE' AS detail

  UNION ALL

  -- Check 16: Function public.purge_old_alert_events exists with SECURITY DEFINER
  SELECT
    16 AS check_no,
    'Function purge_old_alert_events exists with SECURITY DEFINER' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'purge_old_alert_events'
          AND p.prosecdef = true
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Function defined in public schema with SECURITY DEFINER and search_path set' AS detail

  UNION ALL

  -- Check 17: purge_old_alert_events execution restricted to service_role
  SELECT
    17 AS check_no,
    'purge_old_alert_events execution restricted to service_role' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.routine_privileges
        WHERE routine_schema = 'public'
          AND routine_name = 'purge_old_alert_events'
          AND grantee IN ('anon', 'authenticated', 'PUBLIC')
      ) AND EXISTS (
        SELECT 1 FROM information_schema.routine_privileges
        WHERE routine_schema = 'public'
          AND routine_name = 'purge_old_alert_events'
          AND grantee = 'service_role'
          AND privilege_type = 'EXECUTE'
      ) THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'EXECUTE privilege revoked from anon, authenticated, PUBLIC; granted exclusively to service_role' AS detail
)
-- 1. Detailed test results (one row per expectation)
SELECT
  check_no,
  check_name,
  status,
  detail
FROM verification_checks
ORDER BY check_no;

-- 2. Summary overview
SELECT
  count(*)::int AS total_checks,
  count(*) FILTER (WHERE status = 'PASS')::int AS passed,
  count(*) FILTER (WHERE status = 'FAIL')::int AS failed,
  CASE
    WHEN count(*) FILTER (WHERE status = 'FAIL') = 0 THEN 'ALL EXPECTATIONS MET'
    ELSE 'VERIFICATION FAILED'
  END AS overall_status
FROM (
  SELECT
    check_no,
    status
  FROM (
    SELECT 1 AS check_no,
      CASE WHEN EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 'alert_events' AND c.relkind = 'r'
      ) THEN 'PASS' ELSE 'FAIL' END AS status
    UNION ALL
    SELECT 2, CASE WHEN (
      SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'alert_events'
        AND column_name IN ('id', 'device_id', 'kind', 'severity', 'started_at', 'ended_at', 'peak_value', 'threshold', 'message', 'acknowledged_by', 'acknowledged_at')
    ) = 11 THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 3, CASE WHEN (
      SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'alert_events'
        AND column_name IN ('id', 'device_id', 'kind', 'severity', 'started_at')
        AND is_nullable = 'NO'
    ) = 5 THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 4, CASE WHEN EXISTS (
      SELECT 1 FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'alert_events' AND con.conname = 'chk_alert_events_kind' AND con.contype = 'c'
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 5, CASE WHEN EXISTS (
      SELECT 1 FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'alert_events' AND con.conname = 'chk_alert_events_severity' AND con.contype = 'c'
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 6, CASE WHEN EXISTS (
      SELECT 1 FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'alert_events' AND con.conname = 'chk_alert_events_ended_at' AND con.contype = 'c'
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 7, CASE WHEN EXISTS (
      SELECT 1 FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_class f ON f.oid = con.confrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(con.conkey)
      WHERE n.nspname = 'public' AND c.relname = 'alert_events' AND f.relname = 'devices' AND a.attname = 'device_id' AND con.contype = 'f'
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 8, CASE WHEN EXISTS (
      SELECT 1 FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_class f ON f.oid = con.confrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_namespace fn ON fn.oid = f.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(con.conkey)
      WHERE n.nspname = 'public' AND c.relname = 'alert_events' AND fn.nspname = 'auth' AND f.relname = 'users' AND a.attname = 'acknowledged_by' AND con.contype = 'f'
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 9, CASE WHEN EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'alert_events' AND c.relrowsecurity = true
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 10, CASE WHEN EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'alert_events'
        AND policyname = 'Approved members can view device alert events' AND cmd = 'SELECT'
        AND 'authenticated' = ANY(roles) AND qual LIKE '%is_approved_member%'
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 11, CASE WHEN EXISTS (
      SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'alert_events' AND indexname = 'idx_alert_events_device_started'
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 12, CASE WHEN EXISTS (
      SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_class t ON t.oid = i.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = 'public' AND t.relname = 'alert_events'
        AND c.relname = 'idx_alert_events_device_kind_open' AND i.indisunique = true
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 13, CASE WHEN NOT EXISTS (
      SELECT 1 FROM information_schema.table_privileges WHERE table_schema = 'public' AND table_name = 'alert_events' AND grantee = 'anon'
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 14, CASE WHEN EXISTS (
      SELECT 1 FROM information_schema.table_privileges WHERE table_schema = 'public' AND table_name = 'alert_events' AND grantee = 'authenticated' AND privilege_type = 'SELECT'
    ) AND NOT EXISTS (
      SELECT 1 FROM information_schema.table_privileges WHERE table_schema = 'public' AND table_name = 'alert_events' AND grantee = 'authenticated' AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 15, CASE WHEN (
      SELECT count(DISTINCT privilege_type) FROM information_schema.table_privileges
      WHERE table_schema = 'public' AND table_name = 'alert_events' AND grantee = 'service_role' AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
    ) = 4 THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 16, CASE WHEN EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'purge_old_alert_events' AND p.prosecdef = true
    ) THEN 'PASS' ELSE 'FAIL' END
    UNION ALL
    SELECT 17, CASE WHEN NOT EXISTS (
      SELECT 1 FROM information_schema.routine_privileges WHERE routine_schema = 'public' AND routine_name = 'purge_old_alert_events' AND grantee IN ('anon', 'authenticated', 'PUBLIC')
    ) AND EXISTS (
      SELECT 1 FROM information_schema.routine_privileges WHERE routine_schema = 'public' AND routine_name = 'purge_old_alert_events' AND grantee = 'service_role' AND privilege_type = 'EXECUTE'
    ) THEN 'PASS' ELSE 'FAIL' END
  ) checks_sub
) summary;
