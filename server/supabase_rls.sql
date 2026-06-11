-- ═══════════════════════════════════════════════════════════════
-- Power-AI: Supabase Row-Level Security (RLS) Lock-Down Script
-- ═══════════════════════════════════════════════════════════════
--
-- Purpose:
--   Lock ALL application tables so the `anon` key (exposed in the
--   browser for Supabase Realtime subscriptions) CANNOT read, write,
--   update, or delete ANY row via the REST / GraphQL API.
--
--   Your Express backend connects via DATABASE_URL as the `postgres`
--   superuser, which BYPASSES RLS entirely — no impact on server logic.
--
--   Supabase Realtime (postgres_changes) listens on the WAL replication
--   stream, NOT via RLS-gated queries, so realtime events still fire.
--
-- How to run:
--   1. Open Supabase Dashboard → SQL Editor
--   2. Paste this entire script
--   3. Click "Run"
-- ═══════════════════════════════════════════════════════════════

-- ── 1. Enable RLS on every application table ──

ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_state_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE internal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE canned_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;

-- ── 2. Create restrictive policies (deny all via anon/authenticated roles) ──
--    USING (false) = no rows match = zero access for non-superuser roles.

-- contacts
CREATE POLICY "Deny all direct access on contacts"
  ON contacts FOR ALL
  USING (false)
  WITH CHECK (false);

-- users
CREATE POLICY "Deny all direct access on users"
  ON users FOR ALL
  USING (false)
  WITH CHECK (false);

-- messages
CREATE POLICY "Deny all direct access on messages"
  ON messages FOR ALL
  USING (false)
  WITH CHECK (false);

-- ticket_history
CREATE POLICY "Deny all direct access on ticket_history"
  ON ticket_history FOR ALL
  USING (false)
  WITH CHECK (false);

-- audit_logs
CREATE POLICY "Deny all direct access on audit_logs"
  ON audit_logs FOR ALL
  USING (false)
  WITH CHECK (false);

-- agent_state_logs
CREATE POLICY "Deny all direct access on agent_state_logs"
  ON agent_state_logs FOR ALL
  USING (false)
  WITH CHECK (false);

-- sessions
CREATE POLICY "Deny all direct access on sessions"
  ON sessions FOR ALL
  USING (false)
  WITH CHECK (false);

-- internal_notes
CREATE POLICY "Deny all direct access on internal_notes"
  ON internal_notes FOR ALL
  USING (false)
  WITH CHECK (false);

-- canned_responses
CREATE POLICY "Deny all direct access on canned_responses"
  ON canned_responses FOR ALL
  USING (false)
  WITH CHECK (false);

-- system_settings
CREATE POLICY "Deny all direct access on system_settings"
  ON system_settings FOR ALL
  USING (false)
  WITH CHECK (false);

-- ── 3. Ensure Realtime publication includes the tables the dashboard listens to ──
--    (If the publication already exists, this is additive / idempotent.)

BEGIN;
  -- Drop and recreate to ensure clean state
  DROP PUBLICATION IF EXISTS supabase_realtime;
  CREATE PUBLICATION supabase_realtime FOR TABLE
    contacts, users, messages, ticket_history, audit_logs;
COMMIT;

-- ═══════════════════════════════════════════════════════════════
-- Verification: Run these queries AFTER applying the script above
-- to confirm RLS is active.  Expected result: 0 rows for each.
-- ═══════════════════════════════════════════════════════════════
--
--   SET ROLE anon;
--   SELECT count(*) FROM contacts;   -- should return 0
--   SELECT count(*) FROM users;      -- should return 0
--   SELECT count(*) FROM messages;   -- should return 0
--   RESET ROLE;
--
-- ═══════════════════════════════════════════════════════════════
