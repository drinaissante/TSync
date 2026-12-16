-- 03_superadmin.sql: superadmin role protection and admin RPCs.
-- Requires 01_core.sql. Set a superadmin only from the SQL Editor.

-- ---------- superadmin ---------------------------------------------------
-- Only a superadmin may change role or is_superadmin. Runs for every update,
-- including the security definer RPCs below (auth.uid() is still the caller).
create or replace function protect_profile_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.is_superadmin is distinct from old.is_superadmin)
     and auth.uid() is not null and not is_superadmin() then
    raise exception 'Only superadmins can change roles';
  end if;
  return new;
end $$;

drop trigger if exists profiles_protect_fields on profiles;
create trigger profiles_protect_fields
  before update on profiles
  for each row execute function protect_profile_fields();

create or replace function admin_list_users()
returns table (user_id uuid, user_name text, user_email text, user_role app_role, user_created_at timestamptz, user_memberships jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_superadmin() then raise exception 'Superadmins only'; end if;
  return query
  select p.id, p.full_name, p.email, p.role, p.created_at,
    coalesce((
      select jsonb_agg(to_jsonb(x) order by x.group_name)
      from (
        select g.id as group_id, g.name as group_name, 'adviser'::text as relation, 'accepted'::text as status
          from groups g where g.adviser_id = p.id
        union all
        select g.id, g.name, 'co_adviser'::text, 'accepted'::text from groups g where g.co_adviser_id = p.id
        union all
        select g.id, g.name, 'consultant'::text, c.status::text
          from group_consultants c join groups g on g.id = c.group_id where c.consultant_id = p.id
        union all
        select g.id, g.name, m.sub_role::text, 'accepted'::text
          from group_members m join groups g on g.id = m.group_id where m.profile_id = p.id
      ) x
    ), '[]'::jsonb)
  from profiles p
  order by p.created_at desc;
end $$;

create or replace function admin_set_role(p_user uuid, p_role app_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_superadmin() then raise exception 'Superadmins only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'User not found'; end if;

  if p_role not in ('adviser', 'co_adviser') and exists (
    select 1 from groups where adviser_id = p_user or co_adviser_id = p_user
  ) then
    raise exception 'Remove this user from the groups they advise before changing the role';
  end if;
  if p_role <> 'consultant' and exists (select 1 from group_consultants where consultant_id = p_user) then
    raise exception 'Remove this user from the groups they consult for before changing the role';
  end if;
  if p_role <> 'advisee' and exists (select 1 from group_members where profile_id = p_user) then
    raise exception 'Remove this user from their thesis group before changing the role';
  end if;

  update profiles set role = p_role where id = p_user;
end $$;

revoke all on function is_superadmin() from public;
grant execute on function is_superadmin() to authenticated;
revoke all on function admin_list_users() from public;
grant execute on function admin_list_users() to authenticated;
revoke all on function admin_set_role(uuid, app_role) from public;
grant execute on function admin_set_role(uuid, app_role) to authenticated;


