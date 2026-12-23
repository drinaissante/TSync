-- =============================================================================
-- 12_faculty_identity_and_approvals.sql
-- Requires 11_faculty_role_enum.sql (faculty enum value committed there).
--
-- Introduces:
--   1. faculty_capabilities (approved adviser / co_adviser / consultant roles)
--   2. faculty_role_requests + submit/decide RPCs (superadmin approval)
--   3. Migration of legacy staff profiles to role 'faculty' with capabilities
--   4. Per-group single-role enforcement triggers and capability gating
--   5. Updated functions/policies for the binary account model
--   6. Realtime publication for the new tables
--
-- Idempotent: safe to re-run. Never edits shipped migrations (01..11).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables, indexes, grants and RLS
-- -----------------------------------------------------------------------------
create table if not exists public.faculty_capabilities (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  capability public.app_role not null,
  granted_at timestamptz not null default now(),
  constraint faculty_capabilities_allowed check (capability in ('adviser', 'co_adviser', 'consultant')),
  primary key (profile_id, capability)
);

create table if not exists public.faculty_role_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  requested_role public.app_role not null,
  status text not null default 'pending',
  note text not null default '',
  decision_note text not null default '',
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint faculty_role_requests_role_allowed check (requested_role in ('adviser', 'co_adviser', 'consultant')),
  constraint faculty_role_requests_status_allowed check (status in ('pending', 'approved', 'rejected')),
  constraint faculty_role_requests_note_len check (char_length(note) <= 500),
  constraint faculty_role_requests_decision_note_len check (char_length(decision_note) <= 500),
  constraint faculty_role_requests_decided check (status = 'pending' or decided_at is not null)
);

create unique index if not exists faculty_role_requests_pending_unique
  on public.faculty_role_requests (profile_id, requested_role)
  where status = 'pending';

create index if not exists faculty_role_requests_profile_created
  on public.faculty_role_requests (profile_id, created_at desc);

create index if not exists faculty_role_requests_status_created
  on public.faculty_role_requests (status, created_at desc);

create index if not exists faculty_role_requests_decided_by
  on public.faculty_role_requests (decided_by);

alter table public.faculty_capabilities enable row level security;
alter table public.faculty_role_requests enable row level security;

revoke all on table public.faculty_capabilities from public;
revoke all on table public.faculty_role_requests from public;
grant select on table public.faculty_capabilities to authenticated;
grant select on table public.faculty_role_requests to authenticated;

drop policy if exists "Users can read their own capabilities" on public.faculty_capabilities;
create policy "Users can read their own capabilities"
  on public.faculty_capabilities
  for select
  to authenticated
  using (profile_id = auth.uid() or public.is_superadmin());

drop policy if exists "Users can read their own role requests" on public.faculty_role_requests;
create policy "Users can read their own role requests"
  on public.faculty_role_requests
  for select
  to authenticated
  using (profile_id = auth.uid() or public.is_superadmin());

-- -----------------------------------------------------------------------------
-- 2. Capability helper
-- -----------------------------------------------------------------------------
create or replace function public.has_faculty_capability(p_profile uuid, p_capability public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.faculty_capabilities c on c.profile_id = p.id
    where p.id = p_profile
      and p.role = 'faculty'
      and c.capability = p_capability
  );
$$;

revoke all on function public.has_faculty_capability(uuid, public.app_role) from public;
grant execute on function public.has_faculty_capability(uuid, public.app_role) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Backfill legacy staff accounts and capabilities
-- -----------------------------------------------------------------------------
do $$
declare
  conflict_count integer;
begin
  -- Every existing staff role gets its matching capability.
  insert into public.faculty_capabilities (profile_id, capability)
  select p.id, p.role
  from public.profiles p
  where p.role in ('adviser', 'co_adviser', 'consultant')
  on conflict (profile_id, capability) do nothing;

  -- Preserve existing assignments even if a profile's role was inconsistent.
  insert into public.faculty_capabilities (profile_id, capability)
  select g.adviser_id, 'adviser'::public.app_role from public.groups g
  on conflict (profile_id, capability) do nothing;
  insert into public.faculty_capabilities (profile_id, capability)
  select g.co_adviser_id, 'co_adviser'::public.app_role from public.groups g where g.co_adviser_id is not null
  on conflict (profile_id, capability) do nothing;
  insert into public.faculty_capabilities (profile_id, capability)
  select c.consultant_id, 'consultant'::public.app_role from public.group_consultants c
  on conflict (profile_id, capability) do nothing;

  -- Staff identities become faculty; students keep advisee.
  update public.profiles p
     set role = 'faculty'::public.app_role
   where (p.role in ('adviser', 'co_adviser', 'consultant') or exists (
            select 1 from public.faculty_capabilities c where c.profile_id = p.id
          ))
     and p.role <> 'faculty';

  -- Refuse to silently proceed if a legacy profile already holds two roles in one group.
  select count(*) into conflict_count
  from (
    select g.id
    from public.groups g
    join public.group_consultants c
      on c.group_id = g.id
     and (c.consultant_id = g.adviser_id or c.consultant_id = g.co_adviser_id)
    union
    select g.id from public.groups g where g.co_adviser_id = g.adviser_id
  ) conflicts;

  if conflict_count > 0 then
    raise exception 'Existing data has % group(s) where one profile holds multiple roles; resolve those assignments before running this migration', conflict_count;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. One role per faculty member per group + capability-gated assignments
-- -----------------------------------------------------------------------------
create or replace function public.enforce_faculty_group_roles() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.co_adviser_id is not null and new.co_adviser_id = new.adviser_id then
    raise exception 'A faculty member can hold only one role per group';
  end if;
  if not public.has_faculty_capability(new.adviser_id, 'adviser') then
    raise exception 'The group adviser must have an approved adviser role';
  end if;
  if new.co_adviser_id is not null and not public.has_faculty_capability(new.co_adviser_id, 'co_adviser') then
    raise exception 'The co-adviser must have an approved co-adviser role';
  end if;
  if exists (
    select 1 from public.group_consultants c
    where c.group_id = new.id
      and (c.consultant_id = new.adviser_id or c.consultant_id = new.co_adviser_id)
  ) then
    raise exception 'A faculty member can hold only one role per group';
  end if;
  return new;
end $$;

drop trigger if exists groups_enforce_faculty_roles on public.groups;
create trigger groups_enforce_faculty_roles
  before insert or update of adviser_id, co_adviser_id on public.groups
  for each row execute function public.enforce_faculty_group_roles();

create or replace function public.enforce_group_consultant_role() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_faculty_capability(new.consultant_id, 'consultant') then
    raise exception 'The consultant must have an approved consultant role';
  end if;
  if exists (
    select 1 from public.groups g
    where g.id = new.group_id
      and (g.adviser_id = new.consultant_id or g.co_adviser_id = new.consultant_id)
  ) then
    raise exception 'A faculty member can hold only one role per group';
  end if;
  return new;
end $$;

drop trigger if exists group_consultants_enforce_role on public.group_consultants;
create trigger group_consultants_enforce_role
  before insert or update of group_id, consultant_id on public.group_consultants
  for each row execute function public.enforce_group_consultant_role();

revoke all on function public.enforce_faculty_group_roles() from public;
revoke all on function public.enforce_group_consultant_role() from public;

-- -----------------------------------------------------------------------------
-- 5. New user trigger: binary account role only
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
begin
  v_role := case
    when lower(coalesce(new.raw_user_meta_data ->> 'role', '')) = 'faculty' then 'faculty'::public.app_role
    else 'advisee'::public.app_role
  end;

  insert into public.profiles (id, role, full_name, email)
  values (
    new.id,
    v_role,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Faculty role request RPCs
-- -----------------------------------------------------------------------------
create or replace function public.submit_faculty_role_request(
  p_requested_role public.app_role,
  p_note text default ''
)
returns public.faculty_role_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_row public.faculty_role_requests;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  select * into v_me from public.profiles where id = v_uid;
  if not found or v_me.role <> 'faculty' then
    raise exception 'Only faculty accounts can request faculty roles';
  end if;
  if p_requested_role is null or p_requested_role not in ('adviser', 'co_adviser', 'consultant') then
    raise exception 'Choose adviser, co-adviser, or consultant';
  end if;
  if public.has_faculty_capability(v_uid, p_requested_role) then
    raise exception 'You already hold this role';
  end if;
  if exists (
    select 1 from public.faculty_role_requests
    where profile_id = v_uid and requested_role = p_requested_role and status = 'pending'
  ) then
    raise exception 'You already have a pending request for this role';
  end if;

  insert into public.faculty_role_requests (profile_id, requested_role, note)
  values (v_uid, p_requested_role, left(btrim(coalesce(p_note, '')), 500))
  returning * into v_row;
  return v_row;
end $$;

create or replace function public.decide_faculty_role_request(
  p_request_id uuid,
  p_approve boolean,
  p_decision_note text default ''
)
returns public.faculty_role_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.faculty_role_requests;
  v_target_role public.app_role;
begin
  if not public.is_superadmin() then
    raise exception 'Superadmins only';
  end if;

  select * into v_row
  from public.faculty_role_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Role request not found';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'This request has already been decided';
  end if;

  if p_approve then
    select role into v_target_role from public.profiles where id = v_row.profile_id;
    if v_target_role is distinct from 'faculty' then
      raise exception 'This account is no longer a faculty account';
    end if;
    insert into public.faculty_capabilities (profile_id, capability)
    values (v_row.profile_id, v_row.requested_role)
    on conflict (profile_id, capability) do nothing;
  end if;

  update public.faculty_role_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decision_note = left(btrim(coalesce(p_decision_note, '')), 500),
         decided_by = v_uid,
         decided_at = now()
   where id = p_request_id
   returning * into v_row;
  return v_row;
end $$;

revoke all on function public.submit_faculty_role_request(public.app_role, text) from public;
grant execute on function public.submit_faculty_role_request(public.app_role, text) to authenticated;
revoke all on function public.decide_faculty_role_request(uuid, boolean, text) from public;
grant execute on function public.decide_faculty_role_request(uuid, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Existing helpers and RPCs adapted to capability model
-- -----------------------------------------------------------------------------
create or replace function public.is_faculty(uid uuid, kind text) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid
      and p.role = 'faculty'
      and (
        (kind = 'adviser_request' and public.has_faculty_capability(p.id, 'adviser'))
        or (kind = 'consultant_request' and public.has_faculty_capability(p.id, 'consultant'))
      )
  );
$$;

revoke all on function public.is_faculty(uuid, text) from public;
grant execute on function public.is_faculty(uuid, text) to authenticated;

create or replace function public.public_faculty_directory()
returns table (faculty_id uuid, faculty_name text, accepting boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.accepting_requests
  from public.profiles p
  where p.role = 'faculty'
    and exists (
      select 1 from public.faculty_capabilities c
      where c.profile_id = p.id and c.capability = 'adviser'
    )
  order by p.accepting_requests desc, p.full_name;
$$;

create or replace function public.submit_adviser_request(
  p_target uuid,
  p_requester_name text,
  p_requester_email text,
  p_group_name text,
  p_thesis_title text,
  p_abstract text,
  p_member_names text[],
  p_ip_hash text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if p_ip_hash is null then raise exception 'Request could not be verified'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_target
      and p.role = 'faculty'
      and p.accepting_requests
      and public.has_faculty_capability(p.id, 'adviser')
  ) then
    raise exception 'This faculty member is not accepting requests right now';
  end if;
  if (select count(*) from public.access_requests
      where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many requests from this network. Try again later.';
  end if;
  if (select count(*) from public.access_requests
      where lower(requester_email) = lower(p_requester_email) and created_at > now() - interval '1 day') >= 3 then
    raise exception 'This email has already sent 3 requests today.';
  end if;

  insert into public.access_requests (
    kind, target_profile_id, requester_name, requester_email, group_name,
    thesis_title, abstract, member_names, ip_hash
  ) values (
    'adviser_request', p_target, left(trim(p_requester_name), 120), lower(trim(p_requester_email)),
    left(trim(p_group_name), 120), left(trim(coalesce(p_thesis_title, '')), 300),
    left(coalesce(p_abstract, ''), 3000), coalesce(p_member_names, '{}'), p_ip_hash
  ) returning id into new_id;
  return new_id;
end $$;

create or replace function public.redeem_invite(p_token text) returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  inv public.invite_links%rowtype;
  me public.profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into me from public.profiles where id = auth.uid();
  if not found then raise exception 'Profile missing'; end if;

  select * into inv from public.invite_links
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;
  if not found then raise exception 'This invite link is not valid'; end if;
  if inv.revoked_at is not null then raise exception 'This invite link was revoked'; end if;
  if inv.expires_at < now() then raise exception 'This invite link has expired'; end if;

  if inv.target_role = 'advisee' then
    if me.role <> 'advisee' then raise exception 'This link is for student accounts'; end if;
  elsif inv.target_role in ('adviser', 'co_adviser', 'consultant') then
    if me.role <> 'faculty' or not public.has_faculty_capability(me.id, inv.target_role) then
      raise exception 'This invite requires an approved % role on your faculty account', inv.target_role;
    end if;
  end if;

  if exists (select 1 from public.invite_redemptions where invite_id = inv.id and profile_id = me.id) then
    return inv.group_id; -- already joined through this link, idempotent
  end if;
  if inv.use_count >= inv.max_uses then raise exception 'This invite link has reached its limit'; end if;

  if inv.target_role = 'advisee' then
    if coalesce(inv.target_sub_role, 'member') = 'leader' and exists (
      select 1 from public.group_members where group_id = inv.group_id and sub_role = 'leader'
    ) then
      raise exception 'This group already has a leader';
    end if;
    insert into public.group_members (group_id, profile_id, sub_role)
    values (inv.group_id, me.id, coalesce(inv.target_sub_role, 'member'))
    on conflict (group_id, profile_id) do nothing;
  elsif inv.target_role = 'co_adviser' then
    if exists (select 1 from public.groups g where g.id = inv.group_id and g.adviser_id = me.id)
       or exists (select 1 from public.group_consultants c where c.group_id = inv.group_id and c.consultant_id = me.id) then
      raise exception 'You already hold a role in this group';
    end if;
    update public.groups set co_adviser_id = me.id
    where id = inv.group_id and co_adviser_id is null and adviser_id <> me.id;
    if not found then raise exception 'This group already has a co-adviser'; end if;
  elsif inv.target_role = 'consultant' then
    if exists (select 1 from public.groups g where g.id = inv.group_id and (g.adviser_id = me.id or g.co_adviser_id = me.id))
       or exists (select 1 from public.group_consultants c where c.group_id = inv.group_id and c.consultant_id = me.id) then
      raise exception 'You already hold a role in this group';
    end if;
    insert into public.group_consultants (group_id, consultant_id, status, requested_by)
    values (inv.group_id, me.id, 'accepted', 'group');
  else
    raise exception 'Adviser links are not used; create the group from a request';
  end if;

  update public.invite_links set use_count = use_count + 1 where id = inv.id;
  insert into public.invite_redemptions (invite_id, profile_id) values (inv.id, me.id);
  return inv.group_id;
end $$;

create or replace function public.request_group_consultant(
  p_group_id uuid,
  p_note text default ''
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me public.profiles%rowtype;
  g public.groups%rowtype;
  new_id uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or me.role <> 'faculty' or not public.has_faculty_capability(me.id, 'consultant') then
    raise exception 'Only approved consultants can request a group';
  end if;
  select * into g from public.groups where id = p_group_id;
  if not found then raise exception 'Group not found'; end if;
  if g.adviser_id = me.id or g.co_adviser_id = me.id
     or exists (select 1 from public.group_consultants c where c.group_id = g.id and c.consultant_id = me.id) then
    raise exception 'You already hold a role in this group';
  end if;

  insert into public.group_consultants (group_id, consultant_id, status, requested_by)
  values (g.id, me.id, 'pending', 'consultant')
  on conflict (group_id, consultant_id) do nothing;

  insert into public.access_requests (
    kind, target_profile_id, requester_profile_id, group_id, requester_name, requester_email, group_name, abstract
  ) values (
    'consultant_request', g.adviser_id, me.id, g.id, me.full_name, me.email, g.name,
    left(coalesce(p_note, ''), 3000)
  ) returning id into new_id;
  return new_id;
end $$;

create or replace function public.request_group_consultant_by_code(p_code text, p_note text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me public.profiles%rowtype;
  g public.groups%rowtype;
  new_id uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or me.role <> 'faculty' or not public.has_faculty_capability(me.id, 'consultant') then
    raise exception 'Only approved consultants can request a group';
  end if;
  select * into g from public.groups where share_slug = lower(trim(p_code));
  if not found then raise exception 'No group matches that code'; end if;
  if g.adviser_id = me.id or g.co_adviser_id = me.id
     or exists (select 1 from public.group_consultants c where c.group_id = g.id and c.consultant_id = me.id) then
    raise exception 'You already hold a role in this group';
  end if;

  insert into public.group_consultants (group_id, consultant_id, status, requested_by)
  values (g.id, me.id, 'pending', 'consultant')
  on conflict (group_id, consultant_id) do nothing;

  insert into public.access_requests (
    kind, target_profile_id, requester_profile_id, group_id, requester_name, requester_email, group_name, abstract
  ) values (
    'consultant_request', g.adviser_id, me.id, g.id, me.full_name, me.email, g.name,
    left(coalesce(p_note, ''), 3000)
  ) returning id into new_id;
  return new_id;
end $$;

create or replace function public.decide_access_request(p_id uuid, p_accept boolean, p_note text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.access_requests%rowtype;
  new_group uuid;
begin
  select * into r from public.access_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.target_profile_id <> auth.uid() then raise exception 'Not your request'; end if;
  if r.status <> 'pending' then raise exception 'Request already decided'; end if;

  if r.kind = 'consultant_request' then
    if not public.is_group_staff(r.group_id) then raise exception 'Only the adviser can decide this'; end if;
    if p_accept then
      if not public.has_faculty_capability(r.requester_profile_id, 'consultant') then
        raise exception 'This account does not have an approved consultant role';
      end if;
      if exists (
        select 1 from public.groups g
        where g.id = r.group_id and (g.adviser_id = r.requester_profile_id or g.co_adviser_id = r.requester_profile_id)
      ) then
        raise exception 'A faculty member can hold only one role per group';
      end if;
    end if;
    update public.group_consultants
    set status = case when p_accept then 'accepted'::public.request_status else 'rejected'::public.request_status end
    where group_id = r.group_id and consultant_id = r.requester_profile_id;
    update public.access_requests
    set status = case when p_accept then 'accepted'::public.request_status else 'rejected'::public.request_status end,
        decision_note = left(coalesce(p_note, ''), 500),
        group_id = r.group_id
    where id = p_id;
    return r.group_id;
  end if;

  if not p_accept then
    update public.access_requests
    set status = 'rejected', decision_note = left(coalesce(p_note, ''), 500)
    where id = p_id;
    return null;
  end if;

  if not public.has_faculty_capability(r.target_profile_id, 'adviser') then
    raise exception 'This account does not have an approved adviser role';
  end if;

  insert into public.groups (name, thesis_title, abstract, adviser_id, pending_member_names)
  values (r.group_name, r.thesis_title, r.abstract, r.target_profile_id, r.member_names)
  returning id into new_group;
  insert into public.papers (group_id) values (new_group);

  update public.access_requests
  set status = 'accepted', decision_note = left(coalesce(p_note, ''), 500), group_id = new_group
  where id = p_id;
  return new_group;
end $$;

-- -----------------------------------------------------------------------------
-- 8. Dashboard (keeps changeSummary from 10_quick_wins.sql)
-- -----------------------------------------------------------------------------
create or replace function public.adviser_dashboard_stats(p_tz text default 'UTC')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  wk_start timestamptz;
  wk_end timestamptz;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'faculty') then
    raise exception 'Faculty only';
  end if;
  begin
    wk_start := date_trunc('week', now() at time zone p_tz) at time zone p_tz;
  exception when invalid_parameter_value then
    wk_start := date_trunc('week', now() at time zone 'UTC') at time zone 'UTC';
  end;
  wk_end := wk_start + interval '7 days';

  return (
    with mine as (
      select g.id, g.name from public.groups g where g.adviser_id = auth.uid() or g.co_adviser_id = auth.uid()
    ),
    latest as (
      select distinct on (m.id) m.id as group_id, m.name as group_name, v.id as version_id,
             v.version_no, v.submitted_at, v.change_summary
      from mine m
      join public.papers p on p.group_id = m.id
      join public.paper_versions v on v.paper_id = p.id
      where v.submitted_at is not null
      order by m.id, v.submitted_at desc
    ),
    latest_view as (
      select l.*,
        (select min(pv.viewed_at) from public.paper_views pv where pv.version_id = l.version_id) as first_view,
        (select pr.full_name from public.paper_views pv join public.profiles pr on pr.id = pv.viewer_id
           where pv.version_id = l.version_id order by pv.viewed_at desc limit 1) as viewer_name
      from latest l
    ),
    turnaround as (
      select avg(t.hours) as h from (
        select extract(epoch from (min(pv.viewed_at) filter (where pv.viewed_at >= v.submitted_at) - v.submitted_at)) / 3600 as hours
        from public.paper_versions v
        join public.papers p on p.id = v.paper_id
        join mine m on m.id = p.group_id
        join public.paper_views pv on pv.version_id = v.id
        where v.submitted_at is not null
        group by v.id, v.submitted_at
        having min(pv.viewed_at) filter (where pv.viewed_at >= v.submitted_at) is not null
      ) t
    )
    select jsonb_build_object(
      'activeGroups', (select count(*) from mine),
      'consultationsThisWeek', (
        select count(*) from public.consultations c
        where c.host_id = auth.uid() and c.status = 'booked'
          and c.starts_at >= wk_start and c.starts_at < wk_end
      ),
      'turnaroundHours', (select round(h::numeric, 1) from turnaround),
      'pendingUnreviewed', (select count(*) from latest_view where first_view is null),
      'queue', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'groupId', q.group_id, 'groupName', q.group_name, 'versionNo', q.version_no,
          'submittedAt', q.submitted_at, 'changeSummary', q.change_summary,
          'viewerName', q.viewer_name, 'firstView', q.first_view
        ) order by q.submitted_at desc), '[]'::jsonb)
        from latest_view q
        where q.submitted_at > now() - interval '14 days'
      )
    )
  );
end $$;

-- -----------------------------------------------------------------------------
-- 9. Availability / booking functions: host eligibility by capability
-- -----------------------------------------------------------------------------
create or replace function public.slot_is_free(p_host uuid, p_start timestamptz, p_duration int) returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tz text;
  buf int;
  ls timestamp;
  le timestamp;
  dow int;
  s int;
  e int;
begin
  select coalesce(nullif(pr.timezone, ''), 'UTC'), pr.booking_buffer_min
    into tz, buf
  from public.profiles pr
  where pr.id = p_host
    and pr.role = 'faculty'
    and exists (
      select 1 from public.faculty_capabilities fc
      where fc.profile_id = pr.id and fc.capability in ('adviser', 'co_adviser', 'consultant')
    );
  if not found then return false; end if;

  ls := p_start at time zone tz;
  le := ls + make_interval(mins => p_duration);
  if le::date <> ls::date then return false; end if;

  dow := extract(dow from ls)::int;
  s := extract(hour from ls)::int * 60 + extract(minute from ls)::int;
  e := s + p_duration;

  if not exists (
    select 1 from public.availability_blocks a
    where a.owner_id = p_host and a.kind = 'available' and a.day_of_week = dow
      and (extract(epoch from a.start_time) / 60)::int <= s
      and (extract(epoch from a.end_time) / 60)::int >= e
  ) then return false; end if;

  if exists (
    select 1 from public.availability_blocks b
    where b.owner_id = p_host and b.kind = 'busy' and b.day_of_week = dow
      and (extract(epoch from b.start_time) / 60)::int < e + buf
      and (extract(epoch from b.end_time) / 60)::int > s - buf
  ) then return false; end if;

  if exists (
    select 1 from public.consultations c
    where c.host_id = p_host and c.status = 'booked'
      and c.starts_at < p_start + make_interval(mins => p_duration + buf)
      and c.ends_at > p_start - make_interval(mins => buf)
  ) then return false; end if;

  return true;
end $$;

create or replace function public.slot_is_free_excluding(
  p_host uuid,
  p_start timestamptz,
  p_duration int,
  p_exclude_consultation uuid default null
) returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tz text;
  buf int;
  ls timestamp;
  le timestamp;
  dow int;
  s int;
  e int;
begin
  select coalesce(nullif(pr.timezone, ''), 'UTC'), pr.booking_buffer_min
    into tz, buf
  from public.profiles pr
  where pr.id = p_host
    and pr.role = 'faculty'
    and exists (
      select 1 from public.faculty_capabilities fc
      where fc.profile_id = pr.id and fc.capability in ('adviser', 'co_adviser', 'consultant')
    );
  if not found then return false; end if;

  ls := p_start at time zone tz;
  le := ls + make_interval(mins => p_duration);
  if le::date <> ls::date then return false; end if;

  dow := extract(dow from ls)::int;
  s := extract(hour from ls)::int * 60 + extract(minute from ls)::int;
  e := s + p_duration;

  if not exists (
    select 1 from public.availability_blocks a
    where a.owner_id = p_host and a.kind = 'available' and a.day_of_week = dow
      and (extract(epoch from a.start_time) / 60)::int <= s
      and (extract(epoch from a.end_time) / 60)::int >= e
  ) then return false; end if;

  if exists (
    select 1 from public.availability_blocks b
    where b.owner_id = p_host and b.kind = 'busy' and b.day_of_week = dow
      and (extract(epoch from b.start_time) / 60)::int < e + buf
      and (extract(epoch from b.end_time) / 60)::int > s - buf
  ) then return false; end if;

  if exists (
    select 1 from public.consultations c
    where c.host_id = p_host and c.status = 'booked'
      and c.id is distinct from p_exclude_consultation
      and c.starts_at < p_start + make_interval(mins => p_duration + buf)
      and c.ends_at > p_start - make_interval(mins => buf)
  ) then return false; end if;

  return true;
end $$;

create or replace function public.booking_slots(p_host uuid, p_duration int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tz text;
  out jsonb;
begin
  if p_duration not in (30, 45, 60) then raise exception 'Unsupported duration'; end if;
  select coalesce(nullif(pr.timezone, ''), 'UTC') into tz
  from public.profiles pr
  where pr.id = p_host
    and pr.role = 'faculty'
    and exists (
      select 1 from public.faculty_capabilities fc
      where fc.profile_id = pr.id and fc.capability in ('adviser', 'co_adviser', 'consultant')
    );
  if not found then raise exception 'Host not found'; end if;

  with cand as (
    select ((((now() at time zone tz)::date + d.i) + make_interval(mins => m.mins))::timestamp) as ls
    from generate_series(0, 13) as d(i)
    cross join generate_series(0, 1425, 15) as m(mins)
  ),
  windowed as (
    select (c.ls at time zone tz) as s, c.ls
    from cand c
    where exists (
      select 1 from public.availability_blocks a
      where a.owner_id = p_host and a.kind = 'available'
        and a.day_of_week = extract(dow from c.ls)::int
        and a.start_time <= c.ls::time
        and a.end_time >= (c.ls + make_interval(mins => p_duration))::time
    )
  )
  select coalesce(jsonb_agg(to_jsonb(w.s) order by w.s), '[]'::jsonb) into out
  from windowed w
  where w.s > now() + interval '1 hour'
    and w.s <= now() + interval '14 days'
    and public.slot_is_free(p_host, w.s, p_duration);

  return out;
end $$;

create or replace function public.book_consultation(
  p_group_id uuid,
  p_host_id uuid,
  p_starts_at timestamptz,
  p_duration_min int,
  p_mode public.consult_mode,
  p_room text,
  p_meeting_link text,
  p_internal_code boolean default false
) returns table (out_consultation_id uuid, out_join_code text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  is_host boolean;
  new_id uuid;
  code text := null;
  link text := nullif(trim(coalesce(p_meeting_link, '')), '');
  src public.link_source := null;
begin
  if not public.can_access_group(p_group_id) then raise exception 'No access to this group'; end if;
  if p_starts_at <= now() + interval '1 hour' then raise exception 'Choose a time at least 1 hour from now'; end if;
  if p_starts_at > now() + interval '14 days' then raise exception 'Bookings open up to 14 days ahead'; end if;
  if p_duration_min not in (30, 45, 60) then raise exception 'Choose 30, 45 or 60 minutes'; end if;

  select exists (
    select 1 from public.groups g
    where g.id = p_group_id
      and (
        (g.adviser_id = p_host_id and public.has_faculty_capability(p_host_id, 'adviser'))
        or (g.co_adviser_id = p_host_id and public.has_faculty_capability(p_host_id, 'co_adviser'))
      )
    union all
    select 1 from public.group_consultants c
    where c.group_id = p_group_id
      and c.consultant_id = p_host_id
      and c.status = 'accepted'
      and public.has_faculty_capability(p_host_id, 'consultant')
  ) into is_host;
  if not is_host then raise exception 'Host is not assigned to this group'; end if;

  if p_mode = 'face_to_face' then
    if coalesce(trim(p_room), '') = '' then raise exception 'Enter a room or location'; end if;
  elsif p_internal_code then
    code := encode(extensions.gen_random_bytes(9), 'hex');
    src := 'internal';
    link := null;
  else
    if link is null or not (
      link ~* '^https://meet\.google\.com/[a-z0-9-]+(\?.*)?$'
      or link ~* '^https://teams\.microsoft\.com/l/meetup-join/.+'
      or link ~* '^https://teams\.live\.com/.+'
    ) then
      raise exception 'Paste a Google Meet or Microsoft Teams link';
    end if;
    src := 'pasted';
  end if;

  if not public.slot_is_free(p_host_id, p_starts_at, p_duration_min) then
    raise exception 'That time is no longer available. Pick another slot.';
  end if;

  insert into public.consultations (
    group_id, host_id, requester_id, starts_at, duration_min, mode, room,
    meeting_link, link_source, join_code
  ) values (
    p_group_id, p_host_id, auth.uid(), p_starts_at, p_duration_min, p_mode,
    case when p_mode = 'face_to_face' then trim(p_room) else null end,
    case when p_mode = 'online' and src = 'pasted' then link else null end,
    case when p_mode = 'online' then src else null end,
    code
  ) returning id into new_id;

  return query select new_id, code;
end $$;

create or replace function public.booking_directory(p_group_id uuid)
returns table (host_id uuid, host_name text, host_role public.app_role, is_team boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.full_name,
    coalesce(
      (
        select case when g.adviser_id = p.id then 'adviser'::public.app_role else 'co_adviser'::public.app_role end
        from public.groups g
        where g.id = p_group_id and (g.adviser_id = p.id or g.co_adviser_id = p.id)
        limit 1
      ),
      (
        select 'consultant'::public.app_role
        from public.group_consultants c
        where c.group_id = p_group_id and c.consultant_id = p.id and c.status = 'accepted'
        limit 1
      ),
      (
        select c.capability
        from public.faculty_capabilities c
        where c.profile_id = p.id
        order by case c.capability when 'adviser' then 1 when 'co_adviser' then 2 else 3 end
        limit 1
      )
    ) as host_role,
    (
      exists (select 1 from public.groups g where g.id = p_group_id and (g.adviser_id = p.id or g.co_adviser_id = p.id))
      or exists (
        select 1 from public.group_consultants c
        where c.group_id = p_group_id and c.consultant_id = p.id and c.status = 'accepted'
      )
    ) as is_team
  from public.profiles p
  where p.role = 'faculty'
    and exists (
      select 1 from public.faculty_capabilities c
      where c.profile_id = p.id and c.capability in ('adviser', 'co_adviser', 'consultant')
    )
    and public.can_access_group(p_group_id)
  order by is_team desc, p.full_name;
$$;

-- -----------------------------------------------------------------------------
-- 10. Superadmin tools: binary account role and capability-safe demotion
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_role(p_user uuid, p_role public.app_role) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_superadmin() then raise exception 'Superadmins only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'User not found'; end if;
  if p_role not in ('faculty', 'advisee') then
    raise exception 'Account type must be faculty or student';
  end if;

  if p_role = 'advisee' then
    if exists (select 1 from public.groups where adviser_id = p_user or co_adviser_id = p_user) then
      raise exception 'Remove this user from the groups they advise before changing the account type';
    end if;
    if exists (select 1 from public.group_consultants where consultant_id = p_user) then
      raise exception 'Remove this user from the groups they consult for before changing the account type';
    end if;
    delete from public.faculty_capabilities where profile_id = p_user;
    update public.faculty_role_requests
       set status = 'rejected',
           decision_note = 'Account changed to student',
           decided_by = auth.uid(),
           decided_at = now()
     where profile_id = p_user and status = 'pending';
    update public.profiles set role = 'advisee' where id = p_user;
  else
    if exists (select 1 from public.group_members where profile_id = p_user) then
      raise exception 'Remove this user from their thesis group before changing to a faculty account';
    end if;
    update public.profiles set role = 'faculty' where id = p_user;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 11. Policy update for direct consultant inserts
-- -----------------------------------------------------------------------------
drop policy if exists consultants_insert on public.group_consultants;
create policy consultants_insert on public.group_consultants for insert to authenticated with check (
  (requested_by = 'consultant' and consultant_id = auth.uid() and public.has_faculty_capability(auth.uid(), 'consultant'))
  or (requested_by = 'group' and public.is_group_staff(group_id))
);

-- Availability can only be managed by faculty with at least one approved hosting role.
drop policy if exists avail_write on public.availability_blocks;
create policy avail_write on public.availability_blocks for all to authenticated
  using (
    owner_id = auth.uid()
    and (
      public.has_faculty_capability(auth.uid(), 'adviser')
      or public.has_faculty_capability(auth.uid(), 'co_adviser')
      or public.has_faculty_capability(auth.uid(), 'consultant')
    )
  )
  with check (
    owner_id = auth.uid()
    and (
      public.has_faculty_capability(auth.uid(), 'adviser')
      or public.has_faculty_capability(auth.uid(), 'co_adviser')
      or public.has_faculty_capability(auth.uid(), 'consultant')
    )
  );

-- -----------------------------------------------------------------------------
-- 12. Realtime publication
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['faculty_role_requests', 'faculty_capabilities'] loop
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

-- -----------------------------------------------------------------------------
-- 13. Grants
-- -----------------------------------------------------------------------------
revoke all on function public.public_faculty_directory() from public;
grant execute on function public.public_faculty_directory() to anon, authenticated;

revoke all on function public.submit_adviser_request(uuid, text, text, text, text, text, text[], text) from public;
grant execute on function public.submit_adviser_request(uuid, text, text, text, text, text, text[], text) to anon, authenticated;

revoke all on function public.redeem_invite(text) from public;
grant execute on function public.redeem_invite(text) to authenticated;

revoke all on function public.request_group_consultant(uuid, text) from public;
grant execute on function public.request_group_consultant(uuid, text) to authenticated;

revoke all on function public.request_group_consultant_by_code(text, text) from public;
grant execute on function public.request_group_consultant_by_code(text, text) to authenticated;

revoke all on function public.decide_access_request(uuid, boolean, text) from public;
grant execute on function public.decide_access_request(uuid, boolean, text) to authenticated;

revoke all on function public.adviser_dashboard_stats(text) from public;
grant execute on function public.adviser_dashboard_stats(text) to authenticated;

revoke all on function public.slot_is_free(uuid, timestamptz, int) from public;
revoke all on function public.slot_is_free_excluding(uuid, timestamptz, int, uuid) from public;
revoke all on function public.booking_slots(uuid, int) from public;
grant execute on function public.booking_slots(uuid, int) to authenticated;

revoke all on function public.book_consultation(uuid, uuid, timestamptz, int, public.consult_mode, text, text, boolean) from public;
grant execute on function public.book_consultation(uuid, uuid, timestamptz, int, public.consult_mode, text, text, boolean) to authenticated;

revoke all on function public.booking_directory(uuid) from public;
grant execute on function public.booking_directory(uuid) to authenticated;

revoke all on function public.admin_set_role(uuid, public.app_role) from public;
grant execute on function public.admin_set_role(uuid, public.app_role) to authenticated;
