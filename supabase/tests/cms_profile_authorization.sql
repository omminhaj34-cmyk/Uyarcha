-- Exercise the profile migration on a disposable database with Supabase Auth tables.
begin;

insert into auth.users (id, email) values
  ('ad000000-0000-0000-0000-000000000001', 'legacy-admin@example.test'),
  ('ad000000-0000-0000-0000-000000000002', 'legacy-editor@example.test'),
  ('ad000000-0000-0000-0000-000000000003', 'new-editor@example.test'),
  ('ad000000-0000-0000-0000-000000000004', 'new-contributor@example.test'),
  ('ad000000-0000-0000-0000-000000000005', 'explicit-admin@example.test'),
  ('ad000000-0000-0000-0000-000000000006', 'no-profile@example.test');

insert into public.profiles (id, role, cms_role) values
  ('ad000000-0000-0000-0000-000000000001', 'admin', null),
  ('ad000000-0000-0000-0000-000000000002', 'editor', null),
  ('ad000000-0000-0000-0000-000000000003', 'editor', 'editor'),
  ('ad000000-0000-0000-0000-000000000004', 'editor', 'contributor'),
  ('ad000000-0000-0000-0000-000000000005', 'admin', 'super_admin')
on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;

do $$
begin
  assert (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass);
  assert has_table_privilege('authenticated', 'public.profiles', 'SELECT');
  assert not has_table_privilege('anon', 'public.profiles', 'SELECT');
  assert not has_column_privilege('authenticated', 'public.profiles', 'cms_role', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.profiles', 'cms_role', 'INSERT');
  assert not has_function_privilege('anon', 'public.cms_role()', 'EXECUTE');

  begin
    update public.profiles set cms_role = 'invalid' where id = 'ad000000-0000-0000-0000-000000000002';
    raise exception 'Invalid CMS role passed the database check';
  exception when check_violation then null;
  end;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"ad000000-0000-0000-0000-000000000001","aal":"aal1"}', true);
  assert (select count(*) from public.profiles) = 1, 'AAL1 must read only its own profile for MFA setup';
  assert public.cms_role() is null and not public.is_admin(), 'The password session alone must confer no CMS privileges';

  perform set_config('request.jwt.claims', '{"sub":"ad000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
  assert public.cms_role() = 'super_admin' and public.is_admin(), 'An existing legacy admin must retain access with MFA';
  assert (select count(*) from public.profiles) = 1, 'An admin must use the authorized user-management API for other profiles';

  if to_regprocedure('public.cms_set_role(uuid,text)') is not null then
    begin
      perform public.cms_set_role('ad000000-0000-0000-0000-000000000001', 'editor');
      raise exception 'An admin was able to change their own role';
    exception when insufficient_privilege then null;
    end;
  end if;

  perform set_config('request.jwt.claims', '{"sub":"ad000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
  assert public.cms_role() is null, 'The legacy default editor role must confer no CMS access';
  begin
    update public.profiles set role = 'admin', cms_role = 'super_admin'
      where id = 'ad000000-0000-0000-0000-000000000002';
    raise exception 'A regular account was allowed to change its role';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', '{"sub":"ad000000-0000-0000-0000-000000000003","aal":"aal2"}', true);
  assert public.cms_role() = 'editor' and public.cms_can_edit() and not public.is_admin();
  if to_regprocedure('public.cms_set_role(uuid,text)') is not null then
    begin
      perform public.cms_set_role('ad000000-0000-0000-0000-000000000003', 'super_admin');
      raise exception 'An editor assigned themselves Super Admin';
    exception when insufficient_privilege then null;
    end;
  end if;

  perform set_config('request.jwt.claims', '{"sub":"ad000000-0000-0000-0000-000000000004","aal":"aal2"}', true);
  assert public.cms_role() = 'contributor' and not public.cms_can_edit() and not public.is_admin();

  perform set_config('request.jwt.claims', '{"sub":"ad000000-0000-0000-0000-000000000005","aal":"aal2"}', true);
  assert public.cms_role() = 'super_admin' and public.is_admin();

  perform set_config('request.jwt.claims', '{"sub":"ad000000-0000-0000-0000-000000000006","aal":"aal2"}', true);
  assert (select count(*) from public.profiles) = 0 and public.cms_role() is null;
  begin
    insert into public.profiles (id, role, cms_role)
    values ('ad000000-0000-0000-0000-000000000006', 'admin', 'super_admin');
    raise exception 'An account was allowed to create its own privileged profile';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$$;

rollback;
