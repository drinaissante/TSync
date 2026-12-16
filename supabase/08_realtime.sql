-- 08_realtime.sql: publish tables for Supabase Realtime postgres_changes.
-- Requires 01-07. Re-runnable. RLS still applies to every realtime event.
-- replica identity full lets filtered subscriptions match UPDATE/DELETE old rows too.

do $$
declare
  t text;
begin
  foreach t in array array[
    'groups', 'group_members', 'group_consultants',
    'messages', 'paper_versions', 'paper_views',
    'consultations', 'consultation_notes',
    'availability_blocks', 'access_requests', 'invite_links'
  ] loop
    begin
      execute format('alter table public.%I replica identity full', t);
    exception when others then
      raise notice 'could not set replica identity on %: %', t, sqlerrm;
    end;
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception
      when duplicate_object then null;
      when others then
        raise notice 'could not add % to supabase_realtime: %', t, sqlerrm;
    end;
  end loop;
end $$;
