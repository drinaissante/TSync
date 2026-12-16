-- 09_timezone_auto.sql: remember whether a profile's timezone is auto-detected from the browser.
-- Requires 01-08. Re-runnable. Existing profiles that already saved a non-UTC zone keep it as manual.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'timezone_auto'
  ) then
    alter table profiles add column timezone_auto boolean not null default true;
    update profiles set timezone_auto = false where timezone <> 'UTC';
  end if;
end $$;
