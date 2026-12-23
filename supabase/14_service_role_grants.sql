-- =============================================================================
-- 14_service_role_grants.sql
-- Ensures the service-role client (seed, cron, server tooling) has explicit
-- access to every app object in the public schema. Some Supabase projects do
-- not apply default table grants consistently; service_role still bypasses RLS
-- but needs table/sequence/function privileges.
--
-- Idempotent: safe to re-run. Never edits shipped migrations.
-- =============================================================================

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
