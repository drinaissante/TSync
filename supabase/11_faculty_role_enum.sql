-- =============================================================================
-- 11_faculty_role_enum.sql
-- Adds the base "faculty" account identity to the app_role enum.
--
-- This is intentionally its own migration: PostgreSQL cannot use a newly added
-- enum value in the same transaction that adds it, so the rest of the faculty
-- identity work lives in 12_faculty_identity_and_approvals.sql.
--
-- Idempotent: safe to re-run.
-- =============================================================================

alter type public.app_role add value if not exists 'faculty';
