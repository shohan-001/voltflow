-- ============================================================================
-- Migration: 20261110000000_relay_command_failed_status.sql
-- Description: Widen relay_commands.status check constraint to include 'failed'
-- Idempotent: Locates any existing check constraint on status, drops it, and adds the widened constraint.
-- ============================================================================

DO $$
DECLARE
  v_con_name text;
BEGIN
  -- 1. Identify and drop any existing CHECK constraint on the status column of public.relay_commands
  FOR v_con_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class cls ON cls.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
    JOIN pg_attribute att ON att.attrelid = cls.oid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND cls.relname = 'relay_commands'
      AND att.attname = 'status'
      AND con.contype = 'c'
  LOOP
    EXECUTE 'ALTER TABLE public.relay_commands DROP CONSTRAINT ' || quote_ident(v_con_name);
  END LOOP;

  -- 2. Add the widened CHECK constraint allowing ('requested', 'confirmed', 'timeout', 'failed')
  ALTER TABLE public.relay_commands
    ADD CONSTRAINT relay_commands_status_check
    CHECK (status IN ('requested', 'confirmed', 'timeout', 'failed'));
END $$;
