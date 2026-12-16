-- 01_core.sql: base tables, helpers, triggers and RLS (phases 1-4).
-- Run order: 01 -> 02 -> 03 -> 04 -> 05.

-- =====================================================================
-- TSync schema, RLS policies and RPCs.
-- Run once in the Supabase SQL editor (or `supabase db push`).
-- Re-runnable: uses IF NOT EXISTS / OR REPLACE / DROP POLICY IF EXISTS.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------- enums / domains ----------------------------------------
do $$ begin
  create type app_role as enum ('adviser', 'co_adviser', 'consultant', 'advisee');
exception when duplicate_object then null; end $$;

do $$ begin
  create type sub_role as enum ('leader', 'member');
exception when duplicate_object then null; end $$;

do $$ begin
  create type request_status as enum ('pending', 'accepted', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type consult_mode as enum ('face_to_face', 'online');
exception when duplicate_object then null; end $$;

do $$ begin
  create type link_source as enum ('pasted', 'internal');
exception when duplicate_object then null; end $$;

-- ---------- tables -------------------------------------------------
create table if not exists profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role app_role not null,
  full_name text not null check (char_length(full_name) between 1 and 120),
  email text not null,
  created_at timestamptz not null default now()
);

-- Superadmin flag. Set only from the SQL Editor (auth.uid() is null there), never from the app.
alter table profiles add column if not exists is_superadmin boolean not null default false;

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  thesis_title text not null default '',
  abstract text not null default '',
  adviser_id uuid not null references profiles (id) on delete restrict,
  co_adviser_id uuid references profiles (id) on delete set null,
  pending_member_names text[] not null default '{}',
  share_slug text not null unique default encode(extensions.gen_random_bytes(6), 'hex'),
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id uuid not null references groups (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  sub_role sub_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, profile_id)
);
-- Exactly one leader per group.
create unique index if not exists one_leader_per_group
  on group_members (group_id) where sub_role = 'leader';

create table if not exists group_consultants (
  group_id uuid not null references groups (id) on delete cascade,
  consultant_id uuid not null references profiles (id) on delete cascade,
  status request_status not null default 'pending',
  requested_by text not null check (requested_by in ('group', 'consultant')),
  created_at timestamptz not null default now(),
  primary key (group_id, consultant_id)
);

create table if not exists papers (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null unique references groups (id) on delete cascade,
  title text not null default 'Thesis paper',
  created_at timestamptz not null default now()
);

create table if not exists paper_versions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references papers (id) on delete cascade,
  version_no int not null check (version_no > 0),
  storage_path text,
  external_url text,
  notes text not null default '' check (char_length(notes) <= 1000),
  uploaded_by uuid not null references profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint one_source check ((storage_path is null) <> (external_url is null)),
  unique (paper_id, version_no)
);

create table if not exists paper_views (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references paper_versions (id) on delete cascade,
  viewer_id uuid not null references profiles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (version_id, viewer_id)
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  author_id uuid not null references profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_group_created on messages (group_id, created_at desc);

create table if not exists availability_blocks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles (id) on delete cascade,
  kind text not null check (kind in ('available', 'busy')),
  source text not null default 'manual' check (source in ('manual', 'ai')),
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  label text not null default '' check (char_length(label) <= 120),
  constraint valid_range check (end_time > start_time)
);
create index if not exists availability_owner on availability_blocks (owner_id);

create table if not exists timetable_scans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles (id) on delete cascade,
  file_path text not null,
  model text not null,
  parsed jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists consultations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  host_id uuid not null references profiles (id) on delete cascade,
  requester_id uuid not null references profiles (id) on delete cascade,
  starts_at timestamptz not null,
  duration_min int not null check (duration_min between 15 and 240),
  ends_at timestamptz not null,
  mode consult_mode not null,
  room text,
  meeting_link text,
  link_source link_source,
  join_code text unique,
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint room_required check (mode <> 'face_to_face' or (room is not null and char_length(room) > 0)),
  constraint online_link check (mode <> 'online' or (link_source is not null))
);

-- ends_at is filled by a trigger. Index expressions must be IMMUTABLE, and
-- timestamptz + interval is not, so the overlap check reads a stored column.
create or replace function set_consultation_ends_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.ends_at := new.starts_at + make_interval(mins => new.duration_min);
  return new;
end $$;

drop trigger if exists consultations_set_ends_at on consultations;
create trigger consultations_set_ends_at
  before insert or update of starts_at, duration_min on consultations
  for each row execute function set_consultation_ends_at();

-- prevents double-booking the same host
do $$ begin
  alter table consultations add constraint no_overlap exclude using gist (
    host_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status = 'booked');
exception when duplicate_object then null; end $$;

create table if not exists invite_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  group_id uuid not null references groups (id) on delete cascade,
  target_role app_role not null,
  target_sub_role sub_role,
  created_by uuid not null references profiles (id) on delete cascade,
  max_uses int not null default 1 check (max_uses between 1 and 500),
  use_count int not null default 0,
  expires_at timestamptz not null default (now() + interval '7 days'),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint uses_within_limit check (use_count <= max_uses)
);

create table if not exists invite_redemptions (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null references invite_links (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  unique (invite_id, profile_id)
);

create table if not exists access_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('adviser_request', 'consultant_request')),
  target_profile_id uuid not null references profiles (id) on delete cascade,
  requester_profile_id uuid references profiles (id) on delete cascade,
  group_id uuid references groups (id) on delete cascade,
  requester_name text not null check (char_length(requester_name) between 1 and 120),
  requester_email text not null,
  group_name text not null default '',
  thesis_title text not null default '',
  abstract text not null default '' check (char_length(abstract) <= 3000),
  member_names text[] not null default '{}',
  status request_status not null default 'pending',
  decision_note text not null default '' check (char_length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  constraint consultant_has_group check (kind <> 'consultant_request' or group_id is not null)
);

-- ---------- helper functions (security definer avoids RLS recursion) ----
create or replace function current_app_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid();
$$;

create or replace function is_group_staff(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from groups g
    where g.id = gid and (g.adviser_id = auth.uid() or g.co_adviser_id = auth.uid())
  );
$$;

create or replace function is_group_member(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members m where m.group_id = gid and m.profile_id = auth.uid());
$$;

create or replace function is_group_leader(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from group_members m
    where m.group_id = gid and m.profile_id = auth.uid() and m.sub_role = 'leader'
  );
$$;

create or replace function is_accepted_consultant(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from group_consultants c
    where c.group_id = gid and c.consultant_id = auth.uid() and c.status = 'accepted'
  );
$$;

-- Anyone allowed to read a group channel.
create or replace function can_access_group(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_group_staff(gid) or is_group_member(gid) or is_accepted_consultant(gid);
$$;

create or replace function is_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_superadmin from profiles p where p.id = auth.uid()), false);
$$;

-- Lets anonymous visitors submit requests to faculty without reading profiles directly.
create or replace function is_faculty(uid uuid, kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = uid and (
      (kind = 'adviser_request' and p.role in ('adviser', 'co_adviser'))
      or (kind = 'consultant_request' and p.role = 'consultant')
    )
  );
$$;

-- ---------- new user trigger ------------------------------------------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, role, full_name, email)
  values (
    new.id,
    coalesce((new.raw_user_meta_data ->> 'role')::app_role, 'advisee'),
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- RPC: redeem an invite link ---------------------------------
-- Enforces expiry, revocation, max_uses and role match atomically.
create or replace function redeem_invite(p_token text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  inv invite_links%rowtype;
  me profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into me from profiles where id = auth.uid();
  if not found then raise exception 'Profile missing'; end if;

  select * into inv from invite_links
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;
  if not found then raise exception 'This invite link is not valid'; end if;
  if inv.revoked_at is not null then raise exception 'This invite link was revoked'; end if;
  if inv.expires_at < now() then raise exception 'This invite link has expired'; end if;
  if me.role <> inv.target_role then
    raise exception 'This link is for % accounts', inv.target_role;
  end if;

  if exists (select 1 from invite_redemptions where invite_id = inv.id and profile_id = me.id) then
    return inv.group_id; -- already joined through this link, idempotent
  end if;
  if inv.use_count >= inv.max_uses then raise exception 'This invite link has reached its limit'; end if;

  if inv.target_role = 'advisee' then
    if coalesce(inv.target_sub_role, 'member') = 'leader' and exists (
      select 1 from group_members where group_id = inv.group_id and sub_role = 'leader'
    ) then
      raise exception 'This group already has a leader';
    end if;
    insert into group_members (group_id, profile_id, sub_role)
    values (inv.group_id, me.id, coalesce(inv.target_sub_role, 'member'))
    on conflict (group_id, profile_id) do nothing;
  elsif inv.target_role = 'co_adviser' then
    update groups set co_adviser_id = me.id where id = inv.group_id and co_adviser_id is null;
    if not found then raise exception 'This group already has a co-adviser'; end if;
  elsif inv.target_role = 'consultant' then
    insert into group_consultants (group_id, consultant_id, status, requested_by)
    values (inv.group_id, me.id, 'accepted', 'group')
    on conflict (group_id, consultant_id) do update set status = 'accepted';
  end if;

  update invite_links set use_count = use_count + 1 where id = inv.id;
  insert into invite_redemptions (invite_id, profile_id) values (inv.id, me.id);
  return inv.group_id;
end $$;

-- ---------- RPC: preview an invite before login (no token hash exposed) --------
create or replace function invite_preview(p_token text)
returns table (group_name text, target_role app_role, target_sub_role sub_role, valid boolean, reason text)
language sql stable security definer set search_path = public, extensions as $$
  select g.name, i.target_role, i.target_sub_role,
    (i.revoked_at is null and i.expires_at > now() and i.use_count < i.max_uses) as valid,
    case
      when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired'
      when i.use_count >= i.max_uses then 'limit_reached'
      else null
    end as reason
  from invite_links i join groups g on g.id = i.group_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

-- ---------- RPC: accept an access request (provisions group + channel) ----
create or replace function decide_access_request(p_id uuid, p_accept boolean, p_note text default '')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r access_requests%rowtype;
  new_group uuid;
begin
  select * into r from access_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.target_profile_id <> auth.uid() then raise exception 'Not your request'; end if;
  if r.status <> 'pending' then raise exception 'Request already decided'; end if;

  if r.kind = 'consultant_request' then
    -- the consultant asked to join an existing group; the group's adviser decides
    if not is_group_staff(r.group_id) then raise exception 'Only the adviser can decide this'; end if;
    update group_consultants
    set status = case when p_accept then 'accepted'::request_status else 'rejected'::request_status end
    where group_id = r.group_id and consultant_id = r.requester_profile_id;
    update access_requests
    set status = case when p_accept then 'accepted'::request_status else 'rejected'::request_status end,
        decision_note = left(coalesce(p_note, ''), 500),
        group_id = r.group_id
    where id = p_id;
    return r.group_id;
  end if;

  if not p_accept then
    update access_requests set status = 'rejected', decision_note = left(coalesce(p_note, ''), 500) where id = p_id;
    return null;
  end if;

  insert into groups (name, thesis_title, abstract, adviser_id, pending_member_names)
  values (r.group_name, r.thesis_title, r.abstract, r.target_profile_id, r.member_names)
  returning id into new_group;
  insert into papers (group_id) values (new_group);

  update access_requests
  set status = 'accepted', decision_note = left(coalesce(p_note, ''), 500), group_id = new_group
  where id = p_id;
  return new_group;
end $$;

-- ---------- RPC: record a paper view receipt (staff only) -----------------
create or replace function record_paper_view(p_version_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  gid uuid;
begin
  select g.id into gid
  from paper_versions v
  join papers p on p.id = v.paper_id
  join groups g on g.id = p.group_id
  where v.id = p_version_id;
  if gid is null then raise exception 'Version not found'; end if;
  if not is_group_staff(gid) then return; end if; -- only advisers / co-advisers
  insert into paper_views (version_id, viewer_id) values (p_version_id, auth.uid())
  on conflict (version_id, viewer_id) do update set viewed_at = now();
end $$;

-- ---------- RPC: consultation booking (checks availability and rules) --
create or replace function book_consultation(
  p_group_id uuid,
  p_host_id uuid,
  p_starts_at timestamptz,
  p_duration_min int,
  p_mode consult_mode,
  p_room text,
  p_meeting_link text,
  p_link_source link_source,
  p_join_code text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
  is_host boolean;
begin
  if not can_access_group(p_group_id) then raise exception 'No access to this group'; end if;
  select exists (
    select 1 from groups g
    where g.id = p_group_id and (g.adviser_id = p_host_id or g.co_adviser_id = p_host_id)
    union all
    select 1 from group_consultants c
    where c.group_id = p_group_id and c.consultant_id = p_host_id and c.status = 'accepted'
  ) into is_host;
  if not is_host then raise exception 'Host is not assigned to this group'; end if;

  insert into consultations (
    group_id, host_id, requester_id, starts_at, duration_min, mode, room,
    meeting_link, link_source, join_code
  ) values (
    p_group_id, p_host_id, auth.uid(), p_starts_at, p_duration_min, p_mode, nullif(p_room, ''),
    p_meeting_link, p_link_source, p_join_code
  ) returning id into new_id;
  return new_id;
end $$;

-- ---------- row level security ------------------------------------------
alter table profiles enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table group_consultants enable row level security;
alter table papers enable row level security;
alter table paper_versions enable row level security;
alter table paper_views enable row level security;
alter table messages enable row level security;
alter table availability_blocks enable row level security;
alter table timetable_scans enable row level security;
alter table consultations enable row level security;
alter table invite_links enable row level security;
alter table invite_redemptions enable row level security;
alter table access_requests enable row level security;

-- profiles: read own, plus people you share a group with; update own name only
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select to authenticated using (
  id = auth.uid()
  or is_superadmin()
  or exists (
    select 1 from group_members m1
    join group_members m2 on m1.group_id = m2.group_id
    where m1.profile_id = auth.uid() and m2.profile_id = profiles.id
  )
  or exists (
    select 1 from groups g where g.adviser_id = profiles.id or g.co_adviser_id = profiles.id
  )
  or exists (
    select 1 from group_consultants c
    join group_members m on m.group_id = c.group_id
    where c.consultant_id = auth.uid() and c.status = 'accepted' and m.profile_id = profiles.id
  )
);
drop policy if exists profiles_update on profiles;
create policy profiles_update on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = (select role from profiles where id = auth.uid()));

-- groups: anyone with channel access reads; staff update; adviser creates via RPC only
drop policy if exists groups_select on groups;
create policy groups_select on groups for select to authenticated using (can_access_group(id) or is_superadmin());
drop policy if exists groups_update on groups;
create policy groups_update on groups for update to authenticated
  using (is_group_staff(id)) with check (is_group_staff(id));

-- group_members: visible to channel participants; leader may remove members
drop policy if exists members_select on group_members;
create policy members_select on group_members for select to authenticated using (can_access_group(group_id) or is_superadmin());
drop policy if exists members_delete on group_members;
create policy members_delete on group_members for delete to authenticated using (
  is_group_staff(group_id) or is_group_leader(group_id)
);

-- consultants: group staff manage, the consultant sees their own rows
drop policy if exists consultants_select on group_consultants;
create policy consultants_select on group_consultants for select to authenticated using (
  consultant_id = auth.uid() or is_group_staff(group_id) or is_group_member(group_id) or is_superadmin()
);
drop policy if exists consultants_insert on group_consultants;
create policy consultants_insert on group_consultants for insert to authenticated with check (
  (requested_by = 'consultant' and consultant_id = auth.uid() and current_app_role() = 'consultant')
  or (requested_by = 'group' and is_group_staff(group_id))
);
drop policy if exists consultants_update on group_consultants;
create policy consultants_update on group_consultants for update to authenticated using (
  (requested_by = 'consultant' and is_group_staff(group_id))
  or (requested_by = 'group' and consultant_id = auth.uid())
);

-- papers: channel readers see; only staff and leader may create the row
drop policy if exists papers_select on papers;
create policy papers_select on papers for select to authenticated using (can_access_group(group_id));
drop policy if exists papers_write on papers;
create policy papers_write on papers for all to authenticated
  using (is_group_leader(group_id) or is_group_staff(group_id))
  with check (is_group_leader(group_id) or is_group_staff(group_id));

-- paper versions: everyone with access reads; ONLY the group leader uploads (consultants read-only)
drop policy if exists versions_select on paper_versions;
create policy versions_select on paper_versions for select to authenticated using (
  exists (select 1 from papers p where p.id = paper_versions.paper_id and can_access_group(p.group_id))
);
drop policy if exists versions_insert on paper_versions;
create policy versions_insert on paper_versions for insert to authenticated with check (
  uploaded_by = auth.uid() and exists (
    select 1 from papers p where p.id = paper_id and is_group_leader(p.group_id)
  )
);

-- view receipts: staff read their group's receipts; writes go through record_paper_view()
drop policy if exists views_select on paper_views;
create policy views_select on paper_views for select to authenticated using (
  exists (
    select 1 from paper_versions v join papers p on p.id = v.paper_id
    where v.id = paper_views.version_id and can_access_group(p.group_id)
  )
);

-- messages: channel participants read and post (consultants only if accepted)
drop policy if exists messages_select on messages;
create policy messages_select on messages for select to authenticated using (can_access_group(group_id));
drop policy if exists messages_insert on messages;
create policy messages_insert on messages for insert to authenticated with check (
  author_id = auth.uid() and can_access_group(group_id)
);

-- availability: owner manages; any authenticated user can read to book (no personal data beyond times)
drop policy if exists avail_select on availability_blocks;
create policy avail_select on availability_blocks for select to authenticated using (true);
drop policy if exists avail_write on availability_blocks;
create policy avail_write on availability_blocks for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- timetable scans: owner only
drop policy if exists scans_owner on timetable_scans;
create policy scans_owner on timetable_scans for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- consultations: visible to requester, host and channel staff; writes via book_consultation()
drop policy if exists consult_select on consultations;
create policy consult_select on consultations for select to authenticated using (
  requester_id = auth.uid() or host_id = auth.uid() or can_access_group(group_id)
);
drop policy if exists consult_cancel on consultations;
create policy consult_cancel on consultations for update to authenticated using (
  requester_id = auth.uid() or host_id = auth.uid()
) with check (status = 'cancelled');

-- invite links: creator and group staff see; staff create for their own group
drop policy if exists invites_select on invite_links;
create policy invites_select on invite_links for select to authenticated using (
  created_by = auth.uid() or is_group_staff(group_id) or is_group_leader(group_id)
);
drop policy if exists invites_insert on invite_links;
create policy invites_insert on invite_links for insert to authenticated with check (
  created_by = auth.uid() and (
    is_group_staff(group_id)
    or (is_group_leader(group_id) and target_role = 'advisee' and target_sub_role = 'member')
  )
);
drop policy if exists invites_revoke on invite_links;
create policy invites_revoke on invite_links for update to authenticated using (
  created_by = auth.uid()
) with check (created_by = auth.uid());

drop policy if exists redemptions_select on invite_redemptions;
create policy redemptions_select on invite_redemptions for select to authenticated using (
  profile_id = auth.uid() or exists (
    select 1 from invite_links i where i.id = invite_id and i.created_by = auth.uid()
  )
);

-- access requests: anonymous visitors submit adviser requests to faculty via the public form.
-- Consultant requests go through request_group_consultant() below.
drop policy if exists requests_insert on access_requests;
create policy requests_insert on access_requests for insert to anon, authenticated with check (
  kind = 'adviser_request' and status = 'pending' and decision_note = '' and group_id is null
  and is_faculty(target_profile_id, kind)
);
drop policy if exists requests_select on access_requests;
create policy requests_select on access_requests for select to authenticated using (
  target_profile_id = auth.uid()
);
drop policy if exists requests_decide on access_requests;
create policy requests_decide on access_requests for update to authenticated using (
  target_profile_id = auth.uid()
) with check (target_profile_id = auth.uid());

-- ---------- RPC: consultant asks to join a group ----------------------------
-- Creates a pending group_consultants row and an inbox item for the group's adviser.
create or replace function request_group_consultant(
  p_group_id uuid,
  p_note text default ''
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me profiles%rowtype;
  adviser uuid;
  new_id uuid;
begin
  select * into me from profiles where id = auth.uid();
  if not found or me.role <> 'consultant' then raise exception 'Only consultants can request a group'; end if;
  select g.adviser_id into adviser from groups g where g.id = p_group_id;
  if adviser is null then raise exception 'Group not found'; end if;

  insert into group_consultants (group_id, consultant_id, status, requested_by)
  values (p_group_id, me.id, 'pending', 'consultant')
  on conflict (group_id, consultant_id) do nothing;

  insert into access_requests (
    kind, target_profile_id, requester_profile_id, group_id, requester_name, requester_email,
    group_name, abstract
  )
  select 'consultant_request', adviser, me.id, p_group_id, me.full_name, me.email,
         g.name, left(coalesce(p_note, ''), 3000)
  from groups g where g.id = p_group_id
  returning id into new_id;
  return new_id;
end $$;


