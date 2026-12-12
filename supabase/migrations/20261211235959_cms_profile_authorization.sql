-- Install the CMS authorization contract before the Notes schema.
begin;

alter table public.profiles add column if not exists cms_role text;
alter table public.profiles drop constraint if exists profiles_cms_role_check;
alter table public.profiles add constraint profiles_cms_role_check
  check (cms_role in ('super_admin', 'editor', 'contributor'));

alter table public.profiles enable row level security;
drop policy if exists "Admins can manage all profiles" on public.profiles;
drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "CMS clients read only their own profile" on public.profiles;
create policy "CMS clients read only their own profile" on public.profiles
  as restrictive for select to anon, authenticated using ((select auth.uid()) = id);

revoke all on public.profiles from public, anon, authenticated;
revoke insert (id, role, cms_role), update (id, role, cms_role) on public.profiles
  from public, anon, authenticated;
grant select on public.profiles to authenticated;

create or replace function public.cms_role() returns text
language sql stable security definer set search_path = pg_catalog, public
as $$
  select coalesce(p.cms_role, case when p.role = 'admin' then 'super_admin' end)
  from public.profiles p
  where p.id = auth.uid() and auth.jwt()->>'aal' = 'aal2';
$$;
revoke all on function public.cms_role() from public, anon;
grant execute on function public.cms_role() to authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$ select coalesce(public.cms_role() = 'super_admin', false); $$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.cms_can_edit() returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$ select coalesce(public.cms_role() in ('super_admin', 'editor'), false); $$;
revoke all on function public.cms_can_edit() from public, anon;
grant execute on function public.cms_can_edit() to authenticated;

notify pgrst, 'reload schema';

commit;
