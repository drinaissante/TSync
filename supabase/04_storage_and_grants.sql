-- 04_storage_and_grants.sql: storage buckets, storage policies and function grants.
-- Requires 01-03.

-- ---------- storage -----------------------------------------------------
-- papers/     private, path = {group_id}/{version_id}.{ext}
-- timetables/ private, path = {owner_profile_id}/{scan_id}.{ext}
insert into storage.buckets (id, name, public, file_size_limit)
values ('papers', 'papers', false, 20971520),
       ('timetables', 'timetables', false, 10485760)
on conflict (id) do nothing;

drop policy if exists papers_obj_select on storage.objects;
create policy papers_obj_select on storage.objects for select to authenticated using (
  bucket_id = 'papers' and can_access_group(((storage.foldername(name))[1])::uuid)
);
drop policy if exists papers_obj_insert on storage.objects;
create policy papers_obj_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'papers' and is_group_leader(((storage.foldername(name))[1])::uuid)
);
drop policy if exists timetables_obj_owner on storage.objects;
create policy timetables_obj_owner on storage.objects for all to authenticated using (
  bucket_id = 'timetables' and (storage.foldername(name))[1] = auth.uid()::text
) with check (
  bucket_id = 'timetables' and (storage.foldername(name))[1] = auth.uid()::text
);

-- ---------- grants -----------------------------------------------------
revoke all on function invite_preview(text) from public;
grant execute on function invite_preview(text) to anon, authenticated;
revoke all on function is_faculty(uuid, text) from public;
revoke all on function request_group_consultant(uuid, text) from public;
grant execute on function request_group_consultant(uuid, text) to authenticated;
revoke all on function redeem_invite(text) from public;
grant execute on function redeem_invite(text) to authenticated;
revoke all on function decide_access_request(uuid, boolean, text) from public;
grant execute on function decide_access_request(uuid, boolean, text) to authenticated;
revoke all on function record_paper_view(uuid) from public;
grant execute on function record_paper_view(uuid) to authenticated;
revoke all on function book_consultation(uuid, uuid, timestamptz, int, consult_mode, text, text, link_source, text) from public;
grant execute on function book_consultation(uuid, uuid, timestamptz, int, consult_mode, text, text, link_source, text) to authenticated;

