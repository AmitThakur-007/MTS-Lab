-- Rollback: ROLLBACK_20261225_task9_realtime_receive_only.sql
-- Purpose: Revert receive-only RLS policies created by 20261225_task9_realtime_receive_only.sql
--          for all three MTS Lab Realtime broadcast channels.
--
-- IMPORTANT ROLLBACK ORDER:
-- Private channels (`config: { private: true }`) enforce `realtime.messages` RLS policies
-- EVEN when "Allow public access" is enabled. Do NOT run this SQL while client or server
-- code with `private: true` is still deployed, or Realtime subscriptions/broadcasts will fail.
--
-- Safe rollback sequence:
--   1. Re-enable "Allow public access" in Supabase Dashboard -> Realtime -> Settings (if disabled).
--   2. Restore and deploy the previous client + server code (without `private: true`).
--   3. Confirm live clients have reloaded the previous code, THEN run this rollback SQL.

BEGIN;

DROP POLICY IF EXISTS "Allow public receive on mts_app_db_changes" ON realtime.messages;
DROP POLICY IF EXISTS "Allow service_role broadcast on mts_app_db_changes" ON realtime.messages;
DROP POLICY IF EXISTS "Deny browser send on mts_app_db_changes" ON realtime.messages;
DROP POLICY IF EXISTS "Allow receive on mts_staff hmac channels" ON realtime.messages;
DROP POLICY IF EXISTS "Allow service_role broadcast on mts_staff hmac channels" ON realtime.messages;
DROP POLICY IF EXISTS "Allow receive on mts_admin hmac channels" ON realtime.messages;
DROP POLICY IF EXISTS "Allow service_role broadcast on mts_admin hmac channels" ON realtime.messages;

COMMIT;
