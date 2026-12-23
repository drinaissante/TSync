-- =============================================================================
-- 15_group_profile_visibility.sql
-- Lets every participant of a group channel (adviser, co-adviser, member, or
-- accepted consultant) see the profile of the other participants in that same
-- group. Fixes channel loading when profiles RLS previously hid members from
-- staff or accepted consultants from everyone else.
--
-- Idempotent: safe to re-run. Never edits shipped migrations.
-- =============================================================================

create or replace function public.can_view_profile(p_id uuid) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_id = auth.uid()
    or public.is_superadmin()
    or exists (select 1 from public.groups g where g.adviser_id = p_id or g.co_adviser_id = p_id)
    or exists (
      select 1 from public.group_members mine
      join public.group_members theirs on theirs.group_id = mine.group_id
      where mine.profile_id = auth.uid() and theirs.profile_id = p_id
    )
    or exists (
      select 1 from public.group_consultants c
      join public.group_members m on m.group_id = c.group_id
      where c.consultant_id = auth.uid() and c.status = 'accepted' and m.profile_id = p_id
    )
    or exists (
      select 1 from public.groups g
      where public.can_access_group(g.id)
        and (
          g.adviser_id = p_id
          or g.co_adviser_id = p_id
          or exists (
            select 1 from public.group_members m
            where m.group_id = g.id and m.profile_id = p_id
          )
          or exists (
            select 1 from public.group_consultants c
            where c.group_id = g.id and c.consultant_id = p_id and c.status = 'accepted'
          )
        )
    );
$$;

revoke all on function public.can_view_profile(uuid) from public;
grant execute on function public.can_view_profile(uuid) to authenticated;
