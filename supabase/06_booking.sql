-- 06_booking.sql: consultation booking, slot rules, notes, cancellation and host directory (phase 6A).
-- Requires 01-05. Re-runnable.

alter table profiles add column if not exists timezone text not null default 'UTC';
alter table profiles add column if not exists booking_buffer_min int not null default 10
  check (booking_buffer_min between 0 and 60);

-- ---------- notes ----------------------------------------------------------
create table if not exists consultation_notes (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references consultations (id) on delete cascade,
  author_id uuid not null references profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists consultation_notes_consult on consultation_notes (consultation_id, created_at);
alter table consultation_notes enable row level security;

create or replace function is_consult_participant(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from consultations c
    where c.id = cid
      and (c.requester_id = auth.uid() or c.host_id = auth.uid() or can_access_group(c.group_id))
  );
$$;

drop policy if exists notes_select on consultation_notes;
create policy notes_select on consultation_notes for select to authenticated using (
  is_consult_participant(consultation_id)
);
drop policy if exists notes_insert on consultation_notes;
create policy notes_insert on consultation_notes for insert to authenticated with check (
  author_id = auth.uid() and is_consult_participant(consultation_id)
);

-- ---------- slot rules -----------------------------------------------------
-- True when a consultation of p_duration minutes starting at p_start (UTC instant)
-- fits the host's weekly window, avoids busy blocks, and keeps the buffer from other bookings.
create or replace function slot_is_free(p_host uuid, p_start timestamptz, p_duration int) returns boolean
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
  from profiles pr where pr.id = p_host and pr.role in ('adviser', 'co_adviser', 'consultant');
  if not found then return false; end if;

  ls := p_start at time zone tz;
  le := ls + make_interval(mins => p_duration);
  if le::date <> ls::date then return false; end if;

  dow := extract(dow from ls)::int;
  s := extract(hour from ls)::int * 60 + extract(minute from ls)::int;
  e := s + p_duration;

  if not exists (
    select 1 from availability_blocks a
    where a.owner_id = p_host and a.kind = 'available' and a.day_of_week = dow
      and (extract(epoch from a.start_time) / 60)::int <= s
      and (extract(epoch from a.end_time) / 60)::int >= e
  ) then return false; end if;

  if exists (
    select 1 from availability_blocks b
    where b.owner_id = p_host and b.kind = 'busy' and b.day_of_week = dow
      and (extract(epoch from b.start_time) / 60)::int < e + buf
      and (extract(epoch from b.end_time) / 60)::int > s - buf
  ) then return false; end if;

  if exists (
    select 1 from consultations c
    where c.host_id = p_host and c.status = 'booked'
      and c.starts_at < p_start + make_interval(mins => p_duration + buf)
      and c.ends_at > p_start - make_interval(mins => buf)
  ) then return false; end if;

  return true;
end $$;

-- Free start times for the next 14 days, in 15-minute steps, at least 1 hour ahead.
create or replace function booking_slots(p_host uuid, p_duration int default 30)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  tz text;
  out jsonb;
begin
  if p_duration not in (30, 45, 60) then raise exception 'Unsupported duration'; end if;
  select coalesce(nullif(pr.timezone, ''), 'UTC') into tz
  from profiles pr where pr.id = p_host and pr.role in ('adviser', 'co_adviser', 'consultant');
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
      select 1 from availability_blocks a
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
    and slot_is_free(p_host, w.s, p_duration);

  return out;
end $$;

-- ---------- booking ---------------------------------------------------------
drop function if exists book_consultation(uuid, uuid, timestamptz, int, consult_mode, text, text, link_source, text);

create or replace function book_consultation(
  p_group_id uuid,
  p_host_id uuid,
  p_starts_at timestamptz,
  p_duration_min int,
  p_mode consult_mode,
  p_room text,
  p_meeting_link text,
  p_internal_code boolean default false
) returns table (out_consultation_id uuid, out_join_code text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  is_host boolean;
  new_id uuid;
  code text := null;
  link text := nullif(trim(coalesce(p_meeting_link, '')), '');
  src link_source := null;
begin
  if not can_access_group(p_group_id) then raise exception 'No access to this group'; end if;
  if p_starts_at <= now() + interval '1 hour' then raise exception 'Choose a time at least 1 hour from now'; end if;
  if p_starts_at > now() + interval '14 days' then raise exception 'Bookings open up to 14 days ahead'; end if;
  if p_duration_min not in (30, 45, 60) then raise exception 'Choose 30, 45 or 60 minutes'; end if;

  select exists (
    select 1 from groups g where g.id = p_group_id and (g.adviser_id = p_host_id or g.co_adviser_id = p_host_id)
    union all
    select 1 from group_consultants c
    where c.group_id = p_group_id and c.consultant_id = p_host_id and c.status = 'accepted'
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

  if not slot_is_free(p_host_id, p_starts_at, p_duration_min) then
    raise exception 'That time is no longer available. Pick another slot.';
  end if;

  insert into consultations (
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

create or replace function cancel_consultation(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update consultations set status = 'cancelled'
  where id = p_id and status = 'booked' and (requester_id = auth.uid() or host_id = auth.uid());
  if not found then raise exception 'Booking not found or already cancelled'; end if;
end $$;

-- Faculty list for the booking picker. Your group's hosts are flagged and sorted first.
create or replace function booking_directory(p_group_id uuid)
returns table (host_id uuid, host_name text, host_role app_role, is_team boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.role,
    (exists (select 1 from groups g where g.id = p_group_id and (g.adviser_id = p.id or g.co_adviser_id = p.id))
     or exists (select 1 from group_consultants c
                where c.group_id = p_group_id and c.consultant_id = p.id and c.status = 'accepted')) as is_team
  from profiles p
  where p.role in ('adviser', 'co_adviser', 'consultant')
    and can_access_group(p_group_id)
  order by is_team desc, p.role, p.full_name;
$$;

-- ---------- grants ----------------------------------------------------------
revoke all on function is_consult_participant(uuid) from public;
grant execute on function is_consult_participant(uuid) to authenticated;
revoke all on function slot_is_free(uuid, timestamptz, int) from public;
revoke all on function booking_slots(uuid, int) from public;
grant execute on function booking_slots(uuid, int) to authenticated;
revoke all on function book_consultation(uuid, uuid, timestamptz, int, consult_mode, text, text, boolean) from public;
grant execute on function book_consultation(uuid, uuid, timestamptz, int, consult_mode, text, text, boolean) to authenticated;
revoke all on function cancel_consultation(uuid) from public;
grant execute on function cancel_consultation(uuid) to authenticated;
revoke all on function booking_directory(uuid) from public;
grant execute on function booking_directory(uuid) to authenticated;
