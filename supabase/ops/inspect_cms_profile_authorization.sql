-- Read-only production preflight and postflight. This returns no user IDs or secrets.
select
  to_regclass('supabase_migrations.schema_migrations') is not null as migration_ledger_exists,
  to_regclass('public.notes') is not null as notes_schema_exists,
  to_regprocedure('public.cms_dashboard()') is not null as cms_dashboard_exists,
  to_regprocedure('public.cms_role()') is not null as cms_role_rpc_exists,
  has_function_privilege('authenticated', to_regprocedure('public.cms_role()')::oid, 'EXECUTE') as authenticated_cms_role_grant,
  has_function_privilege('anon', to_regprocedure('public.cms_role()')::oid, 'EXECUTE') as anon_cms_role_grant,
  (select c.relrowsecurity from pg_class c where c.oid = 'public.profiles'::regclass) as profiles_rls_enabled,
  (select array_agg(a.attname order by a.attnum)
    from pg_attribute a
    where a.attrelid = 'public.profiles'::regclass and a.attnum > 0 and not a.attisdropped) as profile_columns,
  (select jsonb_agg(jsonb_build_object('policy', p.policyname, 'command', p.cmd, 'roles', p.roles,
      'permissive', p.permissive, 'using', p.qual) order by p.policyname)
    from pg_policies p where p.schemaname = 'public' and p.tablename = 'profiles') as profile_policies,
  has_table_privilege('authenticated', 'public.profiles', 'SELECT') as authenticated_can_select,
  has_table_privilege('anon', 'public.profiles', 'SELECT') as anon_select_grant,
  has_table_privilege('authenticated', 'public.profiles', 'UPDATE') as authenticated_update_grant,
  (select has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')
    from pg_attribute a where a.attrelid = 'public.profiles'::regclass and a.attname = 'cms_role'
      and not a.attisdropped) as authenticated_cms_role_update_grant,
  (select pg_get_constraintdef(c.oid) from pg_constraint c
    where c.conrelid = 'public.profiles'::regclass and c.conname = 'profiles_cms_role_check') as cms_role_constraint,
  (
    select jsonb_build_object(
      'matching_accounts', count(*),
      'email_confirmed', bool_and(u.email_confirmed_at is not null),
      'legacy_role', min(p.role),
      'cms_role', min(to_jsonb(p)->>'cms_role'),
      'verified_totp', bool_and(exists (
        select 1 from auth.mfa_factors f where f.user_id = u.id and f.factor_type = 'totp' and f.status = 'verified'
      ))
    )
    from auth.users u left join public.profiles p on p.id = u.id
    where lower(u.email) = 'uyarchatech@gmail.com'
  ) as existing_administrator;
