-- 07_performance.sql: indexes for RLS lookups and joins, and single-query policy helpers.
-- Requires 01-06. Re-runnable.

-- ---------- indexes used by RLS checks and page queries -------------------
create index if not exists groups_adviser on groups (adviser_id);
create index if not exists groups_co_adviser on groups (co_adviser_id);
create index if not exists group_members_profile on group_members (profile_id);
create index if not exists group_consultants_consultant on group_consultants (consultant_id, status);

create index if not exists consultations_host on consultations (host_id, starts_at) where status = 'booked';
create index if not exists consultations_requester on consultations (requester_id, starts_at desc);
create index if not exists consultations_group on consultations (group_id);

create index if not exists paper_versions_paper on paper_versions (paper_id, version_no desc);
create index if not exists paper_views_version on paper_views (version_id, viewed_at);
create index if not exists availability_owner_day on availability_blocks (owner_id, day_of_week, start_time);
create index if not exists timetable_scans_owner on timetable_scans (owner_id, created_at desc);

create index if not exists access_requests_target on access_requests (target_profile_id, created_at desc);
create index if not exists access_requests_requester on access_requests (requester_profile_id, created_at desc);
create index if not exists access_requests_group on access_requests (group_id);

create index if not exists invite_links_creator on invite_links (created_by, created_at desc);
create index if not exists invite_links_group on invite_links (group_id);
create index if not exists invite_redemptions_profile on invite_redemptions (profile_id);

-- ---------- lighter policy helpers -----------------------------------------
-- One function call per policy check instead of three nested security definer calls.
create or replace function can_access_group(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from groups g
    where g.id = gid and (g.adviser_id = auth.uid() or g.co_adviser_id = auth.uid())
  )
  or exists (
    select 1 from group_members m where m.group_id = gid and m.profile_id = auth.uid()
  )
  or exists (
    select 1 from group_consultants c
    where c.group_id = gid and c.consultant_id = auth.uid() and c.status = 'accepted'
  );
$$;

-- Profile visibility in one query: self, superadmin, faculty of a group, group-mates, or
-- accepted consultant of a group. Uses the indexes above.
create or replace function can_view_profile(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id = auth.uid()
    or is_superadmin()
    or exists (select 1 from groups g where g.adviser_id = p_id or g.co_adviser_id = p_id)
    or exists (
      select 1 from group_members mine
      join group_members theirs on theirs.group_id = mine.group_id
      where mine.profile_id = auth.uid() and theirs.profile_id = p_id
    )
    or exists (
      select 1 from group_consultants c
      join group_members m on m.group_id = c.group_id
      where c.consultant_id = auth.uid() and c.status = 'accepted' and m.profile_id = p_id
    );
$$;

drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select to authenticated using (can_view_profile(id));

revoke all on function can_access_group(uuid) from public;
grant execute on function can_access_group(uuid) to authenticated;
revoke all on function can_view_profile(uuid) from public;
grant execute on function can_view_profile(uuid) to authenticated;

-- Let the planner use statistics on the auth uid lookups inside policies.
analyze profiles;
analyze groups;
analyze group_members;
analyze group_consultants;
analyze consultations;
analyze paper_versions;
analyze paper_views;
analyze availability_blocks;
analyze messages;
