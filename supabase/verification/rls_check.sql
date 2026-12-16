-- ============================================================================
-- MTS Lab Phase 2 Verification Script (READ-ONLY)
-- File: supabase/verification/rls_check.sql
--
-- Purpose:
--   Inspects Row-Level Security status, policies, grants, sequences, functions,
--   triggers, SECURITY DEFINER routines, and Supabase Storage buckets/policies.
--   Contains ZERO mutating statements (SELECT queries only).
-- ============================================================================

-- 1. Row-Level Security (RLS) status on all public tables
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced,
  CASE
    WHEN c.relrowsecurity THEN 'OK'
    ELSE 'CRITICAL: RLS_DISABLED'
  END AS status
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
ORDER BY c.relrowsecurity ASC, c.relname ASC;

-- 2. All active RLS policies in public (check for any unexpected anon/authenticated/public policies)
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Table grants for anon, authenticated, PUBLIC, and service_role
SELECT
  table_schema,
  table_name,
  grantee,
  string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
GROUP BY table_schema, table_name, grantee
ORDER BY
  CASE WHEN grantee IN ('PUBLIC', 'anon', 'authenticated') THEN 0 ELSE 1 END,
  table_name,
  grantee;

-- 4. Public sequences and their grants
SELECT
  s.sequence_schema,
  s.sequence_name,
  u.grantee,
  string_agg(u.privilege_type, ', ' ORDER BY u.privilege_type) AS privileges
FROM information_schema.sequences s
LEFT JOIN information_schema.usage_privileges u
  ON u.object_schema = s.sequence_schema
 AND u.object_name = s.sequence_name
 AND u.object_type = 'SEQUENCE'
WHERE s.sequence_schema = 'public'
GROUP BY s.sequence_schema, s.sequence_name, u.grantee
ORDER BY s.sequence_name, u.grantee;

-- 5. All custom functions & procedures in public + SECURITY DEFINER & search_path inspection
SELECT
  n.nspname AS schema_name,
  p.proname AS routine_name,
  pg_get_function_identity_arguments(p.oid) AS arguments,
  pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config,
  CASE
    WHEN p.prosecdef AND (p.proconfig IS NULL OR NOT EXISTS (
      SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg LIKE 'search_path=%'
    )) THEN 'WARNING: SECURITY_DEFINER_WITHOUT_SEARCH_PATH'
    ELSE 'OK'
  END AS search_path_audit
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND NOT EXISTS (
    SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e'
  )
ORDER BY p.prosecdef DESC, p.proname ASC;

-- 6. Routine EXECUTE privileges for PUBLIC, anon, authenticated, and service_role
SELECT
  routine_schema,
  routine_name,
  grantee,
  privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
ORDER BY routine_name, grantee;

-- 7. Triggers on public tables (to verify audit/append-only protections and inspect function targets)
SELECT
  event_object_schema AS schema_name,
  event_object_table AS table_name,
  trigger_name,
  event_manipulation AS event_type,
  action_timing,
  action_statement
FROM information_schema.triggers
WHERE event_object_schema = 'public'
ORDER BY event_object_table, trigger_name;

-- 8. Supabase Storage buckets and storage.objects RLS policies (read-only audit)
SELECT
  id AS bucket_id,
  name AS bucket_name,
  public AS is_public_bucket,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
ORDER BY name;

SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'storage'
ORDER BY tablename, policyname;
