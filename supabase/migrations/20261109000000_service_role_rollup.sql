-- ============================================================================
-- Migration: 20261109000000_service_role_rollup.sql
-- Purpose: Grant execution rights on public.rollup_and_purge_readings() to
--          service_role so the Fastify cloud backend timer can trigger the
--          aggregation rollup directly, replacing or complementing pg_cron.
-- Security: Revoked from PUBLIC, anon, and authenticated. Idempotent.
-- ============================================================================

DO $$
BEGIN
  -- 1. Revoke execute privileges from unprivileged roles
  REVOKE ALL ON FUNCTION public.rollup_and_purge_readings() FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.rollup_and_purge_readings() FROM anon;
  REVOKE ALL ON FUNCTION public.rollup_and_purge_readings() FROM authenticated;

  -- 2. Grant execute privilege strictly to service_role
  GRANT EXECUTE ON FUNCTION public.rollup_and_purge_readings() TO service_role;
END;
$$;
