-- ============================================================================
-- VoltFlow Supabase Seed Data (DEV ONLY)
-- ============================================================================
-- Note: Contains one clearly fake development device row with a fake 12-hex ID.
-- No claim codes are inserted here; claim codes are generated, hashed, and managed
-- by the Fastify backend administrative provisioning service.

INSERT INTO public.devices (
  id,
  name,
  location_tag,
  tariff_per_kwh_lkr,
  max_members,
  owner_id,
  claimed_at,
  last_seen_at,
  online,
  relay_state
) VALUES (
  '000000000001',
  'Bench Test Socket (Dev Only)',
  'Electronics Lab Bench #1',
  42.00,
  5,
  NULL,
  NULL,
  NULL,
  false,
  'ON'
) ON CONFLICT (id) DO NOTHING;
