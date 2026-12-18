-- Read-only inspection of the live Stage 1-9 database access baseline.
-- Run in Supabase SQL Editor before treating the repository snapshot as a live DB export.

-- 1) RLS flags for the existing protected tables.
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS force_rls
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('training_notes', 'training_note_bootstrap', 'device_registrations')
ORDER BY c.relname;

-- 2) Effective table grants by role.
SELECT
  grantee,
  table_name,
  privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('training_notes', 'training_note_bootstrap', 'device_registrations')
ORDER BY table_name, grantee, privilege_type;

-- 3) Explicit row-level policies. Empty output is expected when service_role bypasses RLS
-- and all browser-facing grants have been revoked.
SELECT
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('training_notes', 'training_note_bootstrap', 'device_registrations')
ORDER BY tablename, policyname;

-- 4) Sequence permissions used by the server-only notes client.
SELECT
  grantee,
  object_name,
  privilege_type
FROM information_schema.role_usage_grants
WHERE object_schema = 'public'
  AND object_name = 'training_notes_id_seq'
ORDER BY grantee, privilege_type;
