-- =============================================================================
-- 10_quick_wins.sql
-- Adds:
--   1. paper_versions.change_summary (optional short changelog per version)
--   2. channel_read_states table + RLS + indexes + upsert RPC
--   3. reschedule_consultation atomic RPC (self-excluding slot check + logs note)
--   4. Realtime publication registration for channel_read_states
--   5. adviser_dashboard_stats updated to include change_summary in the queue
--   6. channel_unread_summary helper for the sidebar/channel list
--
-- Idempotent: safe to re-run. Never edits shipped migrations (01..09).
-- Re-run this file in the SQL Editor after editing it; the functions use
-- CREATE OR REPLACE and the table/column/policy blocks are guarded.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. paper_versions.change_summary
-- -----------------------------------------------------------------------------
alter table public.paper_versions
  add column if not exists change_summary text;

-- Enforce sensible length without breaking existing null rows.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'paper_versions_change_summary_len'
      and conrelid = 'public.paper_versions'::regclass
  ) then
    alter table public.paper_versions
      add constraint paper_versions_change_summary_len
      check (change_summary is null or char_length(change_summary) <= 500);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. channel_read_states
-- Tracks per-user last read timestamp for each thesis group channel.
-- -----------------------------------------------------------------------------
create table if not exists public.channel_read_states (
  group_id     uuid not null references public.groups(id) on delete cascade,
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (group_id, profile_id)
);

-- Indexes for RLS lookups and unread-count queries.
create index if not exists idx_channel_read_states_profile
  on public.channel_read_states (profile_id, group_id);

create index if not exists idx_channel_read_states_group
  on public.channel_read_states (group_id);

alter table public.channel_read_states enable row level security;

-- Table grants (required alongside RLS).
grant select, insert, update, delete on table public.channel_read_states to authenticated;

drop policy if exists "Users can read own channel read states" on public.channel_read_states;
create policy "Users can read own channel read states"
  on public.channel_read_states
  for select
  to authenticated
  using (profile_id = auth.uid() and public.can_access_group(group_id));

drop policy if exists "Users can insert own channel read states" on public.channel_read_states;
create policy "Users can insert own channel read states"
  on public.channel_read_states
  for insert
  to authenticated
  with check (profile_id = auth.uid() and public.can_access_group(group_id));

drop policy if exists "Users can update own channel read states" on public.channel_read_states;
create policy "Users can update own channel read states"
  on public.channel_read_states
  for update
  to authenticated
  using (profile_id = auth.uid() and public.can_access_group(group_id))
  with check (profile_id = auth.uid() and public.can_access_group(group_id));

drop policy if exists "Users can delete own channel read states" on public.channel_read_states;
create policy "Users can delete own channel read states"
  on public.channel_read_states
  for delete
  to authenticated
  using (profile_id = auth.uid());

-- Atomic helper RPC to mark a channel read up to the supplied timestamp
-- (never moves last_read_at backwards). Defaults to the database clock.
create or replace function public.mark_channel_read(
  p_group_id uuid,
  p_read_at  timestamptz default now()
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_result timestamptz;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if not public.can_access_group(p_group_id) then
    raise exception 'Access denied to group';
  end if;

  insert into public.channel_read_states (group_id, profile_id, last_read_at, updated_at)
  values (p_group_id, v_uid, coalesce(p_read_at, now()), now())
  on conflict (group_id, profile_id) do update
    set last_read_at = greatest(channel_read_states.last_read_at, excluded.last_read_at),
        updated_at   = now()
  returning last_read_at into v_result;

  return v_result;
end;
$$;

revoke execute on function public.mark_channel_read(uuid, timestamptz) from public;
grant execute on function public.mark_channel_read(uuid, timestamptz) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. reschedule_consultation RPC
-- Allows host or requester to move a booked consultation to a new valid slot
-- and appends a brief system entry to consultation_notes.
--
-- Slot availability mirrors 06_booking.sql slot_is_free but excludes the
-- consultation being moved so overlapping/changed-duration moves are allowed
-- when no *other* booking or busy block conflicts.
-- -----------------------------------------------------------------------------
create or replace function public.slot_is_free_excluding(
  p_host uuid,
  p_start timestamptz,
  p_duration int,
  p_exclude_consultation uuid default null
) returns boolean
language plpgsql stable security definer set search_path = public as $$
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
  from public.profiles pr where pr.id = p_host and pr.role in ('adviser', 'co_adviser', 'consultant');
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

revoke execute on function public.slot_is_free_excluding(uuid, timestamptz, int, uuid) from public;

create or replace function public.reschedule_consultation(
  p_consultation_id uuid,
  p_new_starts_at   timestamptz,
  p_new_duration_min integer default null,
  p_reason          text default null
)
returns public.consultations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_row      public.consultations;
  v_duration integer;
  v_note     text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_new_starts_at is null then
    raise exception 'Choose a new time';
  end if;

  select *
    into v_row
    from public.consultations
   where id = p_consultation_id
     for update;

  if not found then
    raise exception 'Consultation not found';
  end if;

  if v_row.status <> 'booked' then
    raise exception 'Only booked consultations can be rescheduled';
  end if;

  if v_uid <> v_row.host_id and v_uid <> v_row.requester_id then
    raise exception 'Only the host or requester can reschedule';
  end if;

  v_duration := coalesce(p_new_duration_min, v_row.duration_min);

  if v_duration not in (30, 45, 60) then
    raise exception 'Duration must be 30, 45, or 60 minutes';
  end if;

  if p_new_starts_at < (now() + interval '1 hour') then
    raise exception 'New time must be at least 1 hour from now';
  end if;

  if p_new_starts_at > (now() + interval '14 days') then
    raise exception 'New time cannot be more than 14 days ahead';
  end if;

  if not public.slot_is_free_excluding(v_row.host_id, p_new_starts_at, v_duration, p_consultation_id) then
    raise exception 'Selected slot is no longer available';
  end if;

  begin
    update public.consultations
       set starts_at    = p_new_starts_at,
           duration_min = v_duration
     where id = p_consultation_id
     returning * into v_row;
  exception when exclusion_violation then
    -- Another booking took the slot between the check and the update.
    raise exception 'Selected slot is no longer available';
  end;

  v_note := 'Rescheduled to ' || to_char(p_new_starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI "UTC"')
            || ' (' || v_duration || ' min)';

  if p_reason is not null and btrim(p_reason) <> '' then
    v_note := v_note || ' — ' || left(btrim(p_reason), 240);
  end if;

  insert into public.consultation_notes (consultation_id, author_id, body)
  values (p_consultation_id, v_uid, v_note);

  return v_row;
end;
$$;

revoke execute on function public.reschedule_consultation(uuid, timestamptz, integer, text) from public;
grant execute on function public.reschedule_consultation(uuid, timestamptz, integer, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Realtime publication
-- Adds channel_read_states safely if not already published.
-- (paper_versions, consultations, and consultation_notes are already in 08_realtime.sql)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'channel_read_states'
  ) then
    alter publication supabase_realtime add table public.channel_read_states;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5. adviser_dashboard_stats
-- Same signature and return shape as 02_requests_dashboard.sql, with
-- changeSummary added to each queue entry so the dashboard can show it.
-- -----------------------------------------------------------------------------
create or replace function public.adviser_dashboard_stats(p_tz text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  wk_start timestamptz;
  wk_end timestamptz;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role in ('adviser', 'co_adviser')) then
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

revoke execute on function public.adviser_dashboard_stats(text) from public;
grant execute on function public.adviser_dashboard_stats(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. channel_unread_summary
-- Returns last_read_at, last_message_at and unread_count for every channel the
-- signed-in user can access. Used by fetchChannels to show unread markers
-- without extra per-channel queries.
-- -----------------------------------------------------------------------------
create or replace function public.channel_unread_summary()
returns table (
  group_id        uuid,
  last_read_at    timestamptz,
  last_message_at timestamptz,
  unread_count    bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    g.id as group_id,
    rs.last_read_at,
    lm.last_message_at,
    coalesce((
      select count(*)
      from public.messages m
      where m.group_id = g.id
        and (rs.last_read_at is null or m.created_at > rs.last_read_at)
    ), 0)::bigint as unread_count
  from public.groups g
  left join public.channel_read_states rs
    on rs.group_id = g.id and rs.profile_id = auth.uid()
  left join lateral (
    select max(m.created_at) as last_message_at
    from public.messages m
    where m.group_id = g.id
  ) lm on true
  where auth.uid() is not null
    and (public.can_access_group(g.id) or public.is_superadmin())
$$;

revoke execute on function public.channel_unread_summary() from public;
grant execute on function public.channel_unread_summary() to authenticated;
