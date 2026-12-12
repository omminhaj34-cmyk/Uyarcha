-- Read-only inspection of the public CMS and search release contract.
with targets as (
  select c.oid, c.relname, c.relkind, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in (
    'profiles', 'posts', 'jobs', 'certificates', 'notes', 'note_curricula', 'admin_activity_logs',
    'contact_messages', 'site_settings', 'public_notes', 'cms_notes_with_context', 'media_files', 'study_catalog', 'study_index', 'note_events'
  ) and c.relkind in ('r', 'v')
), routines as (
  select p.proname, pg_get_function_identity_arguments(p.oid) as arguments, pg_get_function_result(p.oid) as result,
    has_function_privilege('anon', p.oid, 'execute') as anonymous_execute,
    has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and (p.proname like 'cms_%' or p.proname like 'study_%'
    or p.proname in ('global_search', 'public_note_asset', 'record_study_event', 'increment_views'))
)
select
  to_regclass('supabase_migrations.schema_migrations')::text as migration_ledger,
  (select jsonb_agg(to_jsonb(targets) - 'oid' order by relname) from targets) as relations,
  (select jsonb_agg(to_jsonb(routines) order by proname) from routines) as functions,
  (select jsonb_agg(jsonb_build_object('bucket', id, 'public', public, 'limit', file_size_limit) order by id)
    from storage.buckets where id in ('Image', 'images', 'notes-pdfs', 'notes-thumbnails', 'blog-images', 'certificate-images', 'company-logos')) as buckets,
  (select jsonb_agg(jsonb_build_object('role', api_role, 'table', relation, 'insert', has_table_privilege(api_role, relation, 'insert'),
    'update', has_table_privilege(api_role, relation, 'update'), 'delete', has_table_privilege(api_role, relation, 'delete')))
    from unnest(array['anon', 'authenticated']) api_role cross join unnest(array['public.posts', 'public.jobs', 'public.certificates', 'public.profiles']) relation
  ) as content_privileges,
  (select jsonb_agg(jsonb_build_object('table', tablename, 'policy', policyname, 'roles', roles, 'command', cmd)
    order by schemaname, tablename, policyname) from pg_policies where
    (schemaname = 'public' and tablename in ('posts', 'jobs', 'certificates', 'profiles', 'admin_activity_logs'))
    or (schemaname = 'storage' and tablename = 'objects')) as access_policies;
