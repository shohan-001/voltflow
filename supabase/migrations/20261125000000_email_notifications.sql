-- ============================================================================
-- Migration: 20261125000000_email_notifications.sql
-- Description: Notification preferences, email outbox, and announcements
-- ============================================================================

-- 1. Notification Preferences Table
CREATE TABLE IF NOT EXISTS public.notification_prefs (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  join_requests boolean NOT NULL DEFAULT true,
  membership_decisions boolean NOT NULL DEFAULT true,
  alerts_critical boolean NOT NULL DEFAULT true,
  alerts_warning boolean NOT NULL DEFAULT false,
  offline_alerts boolean NOT NULL DEFAULT true,
  announcements boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS: Default deny, users can SELECT, INSERT, and UPDATE only their own row
ALTER TABLE public.notification_prefs ENABLE ROW LEVEL SECURITY;

CREATE POLICY notification_prefs_select_own ON public.notification_prefs
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY notification_prefs_update_own ON public.notification_prefs
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY notification_prefs_insert_own ON public.notification_prefs
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY notification_prefs_service_role ON public.notification_prefs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE ON public.notification_prefs TO authenticated;
GRANT ALL ON public.notification_prefs TO service_role;

-- 2. Email Outbox Table (Queued and rate-limited worker storage)
-- Note: Recipient email is strictly NEVER stored in outbox; resolved via Supabase admin at send time
CREATE TABLE IF NOT EXISTS public.email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 0,
  send_after timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_queue ON public.email_outbox (status, send_after) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS idx_email_outbox_created_at ON public.email_outbox (created_at);
CREATE INDEX IF NOT EXISTS idx_email_outbox_user_id ON public.email_outbox (user_id);
CREATE INDEX IF NOT EXISTS idx_email_outbox_dedupe_key ON public.email_outbox (dedupe_key);

ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;

-- Outbox is strictly service-role only
CREATE POLICY email_outbox_service_role ON public.email_outbox
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON public.email_outbox FROM authenticated, anon, public;
GRANT ALL ON public.email_outbox TO service_role;

-- 3. Announcements Table
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  subject text NOT NULL,
  body text NOT NULL,
  audience text NOT NULL CHECK (audience IN ('all', 'owners', 'device')),
  device_id text REFERENCES public.devices(device_id) ON DELETE SET NULL,
  important boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  recipient_count integer NOT NULL DEFAULT 0
);

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

CREATE POLICY announcements_service_role ON public.announcements
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON public.announcements FROM authenticated, anon, public;
GRANT ALL ON public.announcements TO service_role;

-- 4. Outbox Retention Cleanup Function (Deletes sent/failed/skipped rows older than 30 days)
CREATE OR REPLACE FUNCTION public.cleanup_email_outbox(p_days integer DEFAULT 30)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM public.email_outbox
  WHERE status IN ('sent', 'failed', 'skipped')
    AND created_at < (now() - (p_days || ' days')::interval);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_email_outbox FROM authenticated, anon, public;
GRANT EXECUTE ON FUNCTION public.cleanup_email_outbox TO service_role;
