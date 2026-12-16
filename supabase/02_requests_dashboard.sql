-- 02_requests_dashboard.sql: public adviser requests, rate limits, consultant codes, dashboard stats (phase 5).
-- Requires 01_core.sql.

-- ---------- phase 5: requests, review turnaround, dashboard ------------------
alter table profiles add column if not exists accepting_requests boolean not null default true;
alter table paper_versions add column if not exists submitted_at timestamptz;
alter table access_requests add column if not exists ip_hash text;
create index if not exists access_requests_ip_time on access_requests (ip_hash, created_at);
create index if not exists access_requests_email_time on access_requests (lower(requester_email), created_at);

-- Anonymous visitors no longer insert directly. Every submission goes through submit_adviser_request().
drop policy if exists requests_insert on access_requests;
drop policy if exists requests_requester_select on access_requests;
create policy requests_requester_select on access_requests for select to authenticated using (
  requester_profile_id = auth.uid()
);

-- Leaders may set submitted_at on their group's versions, and nothing else.
drop policy if exists versions_submit on paper_versions;
create policy versions_submit on paper_versions for update to authenticated using (
  exists (select 1 from papers p where p.id = paper_id and is_group_leader(p.group_id))
) with check (
  exists (select 1 from papers p where p.id = paper_id and is_group_leader(p.group_id))
);
revoke update on paper_versions from authenticated;
grant update (submitted_at) on paper_versions to authenticated;

-- Shared request page: faculty names and availability only.
create or replace function public_faculty_directory()
returns table (faculty_id uuid, faculty_name text, accepting boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.accepting_requests
  from profiles p
  where p.role in ('adviser', 'co_adviser')
  order by p.accepting_requests desc, p.full_name;
$$;

-- Public adviser request. Called by a server action after Turnstile verification.
create or replace function submit_adviser_request(
  p_target uuid,
  p_requester_name text,
  p_requester_email text,
  p_group_name text,
  p_thesis_title text,
  p_abstract text,
  p_member_names text[],
  p_ip_hash text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
begin
  if p_ip_hash is null then raise exception 'Request could not be verified'; end if;
  if not exists (
    select 1 from profiles where id = p_target and role in ('adviser', 'co_adviser') and accepting_requests
  ) then
    raise exception 'This faculty member is not accepting requests right now';
  end if;
  if (select count(*) from access_requests
      where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many requests from this network. Try again later.';
  end if;
  if (select count(*) from access_requests
      where lower(requester_email) = lower(p_requester_email) and created_at > now() - interval '1 day') >= 3 then
    raise exception 'This email has already sent 3 requests today.';
  end if;

  insert into access_requests (
    kind, target_profile_id, requester_name, requester_email, group_name,
    thesis_title, abstract, member_names, ip_hash
  ) values (
    'adviser_request', p_target, left(trim(p_requester_name), 120), lower(trim(p_requester_email)),
    left(trim(p_group_name), 120), left(trim(coalesce(p_thesis_title, '')), 300),
    left(coalesce(p_abstract, ''), 3000), coalesce(p_member_names, '{}'), p_ip_hash
  ) returning id into new_id;
  return new_id;
end $$;

-- Consultant asks to join a group using the group's share code (shown to staff in the channel).
create or replace function request_group_consultant_by_code(p_code text, p_note text default '')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me profiles%rowtype;
  g groups%rowtype;
  new_id uuid;
begin
  select * into me from profiles where id = auth.uid();
  if not found or me.role <> 'consultant' then raise exception 'Only consultants can request a group'; end if;
  select * into g from groups where share_slug = lower(trim(p_code));
  if not found then raise exception 'No group matches that code'; end if;

  insert into group_consultants (group_id, consultant_id, status, requested_by)
  values (g.id, me.id, 'pending', 'consultant')
  on conflict (group_id, consultant_id) do nothing;

  insert into access_requests (
    kind, target_profile_id, requester_profile_id, group_id, requester_name, requester_email, group_name, abstract
  ) values (
    'consultant_request', g.adviser_id, me.id, g.id, me.full_name, me.email, g.name,
    left(coalesce(p_note, ''), 3000)
  ) returning id into new_id;
  return new_id;
end $$;

-- Dashboard metrics for the signed-in faculty member, in one round trip.
create or replace function adviser_dashboard_stats(p_tz text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  wk_start timestamptz;
  wk_end timestamptz;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role in ('adviser', 'co_adviser')) then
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
      select g.id, g.name from groups g where g.adviser_id = auth.uid() or g.co_adviser_id = auth.uid()
    ),
    latest as (
      select distinct on (m.id) m.id as group_id, m.name as group_name, v.id as version_id,
             v.version_no, v.submitted_at
      from mine m
      join papers p on p.group_id = m.id
      join paper_versions v on v.paper_id = p.id
      where v.submitted_at is not null
      order by m.id, v.submitted_at desc
    ),
    latest_view as (
      select l.*,
        (select min(pv.viewed_at) from paper_views pv where pv.version_id = l.version_id) as first_view,
        (select pr.full_name from paper_views pv join profiles pr on pr.id = pv.viewer_id
           where pv.version_id = l.version_id order by pv.viewed_at desc limit 1) as viewer_name
      from latest l
    ),
    turnaround as (
      select avg(t.hours) as h from (
        select extract(epoch from (min(pv.viewed_at) filter (where pv.viewed_at >= v.submitted_at) - v.submitted_at)) / 3600 as hours
        from paper_versions v
        join papers p on p.id = v.paper_id
        join mine m on m.id = p.group_id
        join paper_views pv on pv.version_id = v.id
        where v.submitted_at is not null
        group by v.id, v.submitted_at
        having min(pv.viewed_at) filter (where pv.viewed_at >= v.submitted_at) is not null
      ) t
    )
    select jsonb_build_object(
      'activeGroups', (select count(*) from mine),
      'consultationsThisWeek', (
        select count(*) from consultations c
        where c.host_id = auth.uid() and c.status = 'booked'
          and c.starts_at >= wk_start and c.starts_at < wk_end
      ),
      'turnaroundHours', (select round(h::numeric, 1) from turnaround),
      'pendingUnreviewed', (select count(*) from latest_view where first_view is null),
      'queue', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'groupId', q.group_id, 'groupName', q.group_name, 'versionNo', q.version_no,
          'submittedAt', q.submitted_at, 'viewerName', q.viewer_name, 'firstView', q.first_view
        ) order by q.submitted_at desc), '[]'::jsonb)
        from latest_view q
        where q.submitted_at > now() - interval '14 days'
      )
    )
  );
end $$;

revoke all on function public_faculty_directory() from public;
grant execute on function public_faculty_directory() to anon, authenticated;
revoke all on function submit_adviser_request(uuid, text, text, text, text, text, text[], text) from public;
grant execute on function submit_adviser_request(uuid, text, text, text, text, text, text[], text) to anon, authenticated;
revoke all on function request_group_consultant_by_code(text, text) from public;
grant execute on function request_group_consultant_by_code(text, text) to authenticated;
revoke all on function adviser_dashboard_stats(text) from public;
grant execute on function adviser_dashboard_stats(text) to authenticated;


