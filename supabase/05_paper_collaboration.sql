-- 05_paper_collaboration.sql
-- Any group member (leader or member) can publish paper versions and submit them for review.
-- Consultants stay view-only. Uploads roll back on failure, and orphan files can be listed for cleanup.
-- Requires 01-04. Re-runnable.

create index if not exists paper_versions_storage_path on paper_versions (storage_path);

-- Versions: members publish, members submit for review.
drop policy if exists versions_insert on paper_versions;
create policy versions_insert on paper_versions for insert to authenticated with check (
  uploaded_by = auth.uid() and exists (
    select 1 from papers p where p.id = paper_id and is_group_member(p.group_id)
  )
);

drop policy if exists versions_submit on paper_versions;
create policy versions_submit on paper_versions for update to authenticated using (
  exists (select 1 from papers p where p.id = paper_id and is_group_member(p.group_id))
) with check (
  exists (select 1 from papers p where p.id = paper_id and is_group_member(p.group_id))
);

-- Storage: members upload into their group folder.
drop policy if exists papers_obj_insert on storage.objects;
create policy papers_obj_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'papers' and is_group_member(((storage.foldername(name))[1])::uuid)
);

-- Storage: a member may delete a file in their group folder only while no version references it.
-- This is what lets the app roll back a failed save.
drop policy if exists papers_obj_delete on storage.objects;
create policy papers_obj_delete on storage.objects for delete to authenticated using (
  bucket_id = 'papers'
  and is_group_member(((storage.foldername(name))[1])::uuid)
  and not exists (select 1 from paper_versions v where v.storage_path = storage.objects.name)
);

-- Orphan check used by the scheduled cleanup. Only the service role may call it.
-- The one-day age floor protects uploads that are still in progress.
create or replace function orphaned_paper_files(p_older_than interval default interval '1 day')
returns table (file_name text)
language sql stable security definer set search_path = public, storage as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'papers'
    and o.created_at < now() - p_older_than
    and not exists (select 1 from paper_versions v where v.storage_path = o.name);
$$;

revoke all on function orphaned_paper_files(interval) from public, anon, authenticated;
grant execute on function orphaned_paper_files(interval) to service_role;
