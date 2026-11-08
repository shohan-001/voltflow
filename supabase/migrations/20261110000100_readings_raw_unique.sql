-- ============================================================================
-- Migration: 20261110000100_readings_raw_unique.sql
-- Description: Enforce unique constraint on readings_raw (device_id, received_at)
-- Idempotent: Deduplicates existing rows keeping lowest id, creates unique index,
--             and only drops the old non-unique index after the unique index exists.
-- ============================================================================

-- 1. Deduplicate any pre-existing duplicate (device_id, received_at) pairs, preserving lowest id
DELETE FROM public.readings_raw r1
USING public.readings_raw r2
WHERE r1.device_id = r2.device_id
  AND r1.received_at = r2.received_at
  AND r1.id > r2.id;

-- 2. Create UNIQUE index if it does not already exist
CREATE UNIQUE INDEX IF NOT EXISTS uq_readings_raw_device_received
  ON public.readings_raw (device_id, received_at);

-- 3. Drop the legacy non-unique index only if the unique index exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = 'uq_readings_raw_device_received'
      AND n.nspname = 'public'
  ) THEN
    DROP INDEX IF EXISTS public.idx_readings_raw_device_received;
  END IF;
END $$;
