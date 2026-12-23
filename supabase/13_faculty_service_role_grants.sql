-- =============================================================================
-- 13_faculty_service_role_grants.sql
-- Fixes service-role access to the faculty approval tables created in 12.
-- The seed script and server-side tooling use the service role client.
-- Idempotent: safe to re-run. Never edits shipped migrations.
-- =============================================================================

grant all on table public.faculty_capabilities to service_role;
grant all on table public.faculty_role_requests to service_role;

grant execute on function public.has_faculty_capability(uuid, public.app_role) to service_role;
grant execute on function public.submit_faculty_role_request(public.app_role, text) to service_role;
grant execute on function public.decide_faculty_role_request(uuid, boolean, text) to service_role;
