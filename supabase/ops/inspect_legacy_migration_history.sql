-- Read-only evidence for the October migration history review.
with targets(schema_name, table_name) as (
  values ('public', 'profiles'), ('public', 'posts'), ('public', 'certificates'), ('public', 'jobs'),
    ('public', 'categories'), ('public', 'tags'), ('public', 'post_tags'), ('public', 'notes'), ('storage', 'objects')
), relations as (
  select t.*, c.oid, c.relrowsecurity as rls, c.relforcerowsecurity as force_rls
  from targets t left join pg_namespace n on n.nspname = t.schema_name
  left join pg_class c on c.relnamespace = n.oid and c.relname = t.table_name
), audited_roles(role_name) as (values ('anon'), ('authenticated'), ('service_role')),
functions(signature) as (
  values ('public.cms_role()'), ('public.is_admin()'), ('public.cms_can_edit()'), ('public.increment_views(uuid)'),
    ('public.cms_save_note(jsonb,uuid[],timestamptz)'), ('public.cms_note_action(uuid[],text)'),
    ('public.cms_storage_read(text,text)'), ('public.cms_finish_media_removal(uuid,uuid)'),
    ('public.global_search(text,text,integer,integer,boolean)')
)
select jsonb_build_object(
  'ledger', (select jsonb_agg(jsonb_build_object('version', version, 'name', name) order by version)
    from supabase_migrations.schema_migrations),
  'extensions', (select jsonb_object_agg(e.extname, n.nspname) from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace where e.extname in ('pgcrypto', 'pg_trgm')),
  'tables', (select jsonb_agg(jsonb_build_object('schema', schema_name, 'table', table_name, 'exists', oid is not null,
    'rls', rls, 'force_rls', force_rls) order by schema_name, table_name) from relations),
  'columns', (select jsonb_object_agg(table_name, columns) from (
    select r.table_name, jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
      'required', a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum) as columns
    from relations r join pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where r.schema_name = 'public' group by r.table_name
  ) definitions),
  'constraints', (select jsonb_object_agg(table_name, constraints) from (
    select r.table_name, jsonb_agg(jsonb_build_object('name', c.conname, 'definition', pg_get_constraintdef(c.oid),
      'validated', c.convalidated) order by c.conname) as constraints
    from relations r join pg_constraint c on c.conrelid = r.oid
    where r.schema_name = 'public' group by r.table_name
  ) definitions),
  'indexes', (select jsonb_object_agg(table_name, indexes) from (
    select r.table_name, jsonb_agg(jsonb_build_object('name', i.relname, 'definition', pg_get_indexdef(i.oid),
      'valid', ix.indisvalid) order by i.relname) as indexes
    from relations r join pg_index ix on ix.indrelid = r.oid join pg_class i on i.oid = ix.indexrelid
    where r.schema_name = 'public' group by r.table_name
  ) definitions),
  'grants', (select jsonb_object_agg(target, grants) from (
    select r.schema_name || '.' || r.table_name as target, jsonb_object_agg(a.role_name, jsonb_build_object(
      'select', has_table_privilege(a.role_name, r.oid, 'SELECT'), 'insert', has_table_privilege(a.role_name, r.oid, 'INSERT'),
      'update', has_table_privilege(a.role_name, r.oid, 'UPDATE'), 'delete', has_table_privilege(a.role_name, r.oid, 'DELETE')
    )) as grants from relations r cross join audited_roles a where r.oid is not null group by target
  ) definitions),
  'policies', (select jsonb_object_agg(target, policies) from (
    select p.schemaname || '.' || p.tablename as target, jsonb_agg(jsonb_build_object(
      'name', p.policyname, 'mode', p.permissive, 'roles', p.roles, 'command', p.cmd,
      'using', regexp_replace(p.qual, $redact$'[A-Za-z0-9_.=/+:-]{24,}'$redact$, '''[redacted]''', 'g'),
      'with_check', regexp_replace(p.with_check, $redact$'[A-Za-z0-9_.=/+:-]{24,}'$redact$, '''[redacted]''', 'g')
    ) order by p.policyname) as policies from pg_policies p join targets t on (t.schema_name, t.table_name) = (p.schemaname, p.tablename)
    group by target
  ) definitions),
  'functions', (select jsonb_object_agg(f.signature, jsonb_build_object(
    'exists', p.oid is not null, 'definer', p.prosecdef, 'body_md5', md5(btrim(regexp_replace(p.prosrc, '[[:space:]]+', ' ', 'g'))),
    'search_path', (select setting from unnest(p.proconfig) setting where setting like 'search_path=%'),
    'anon_execute', has_function_privilege('anon', p.oid, 'EXECUTE'),
    'authenticated_execute', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
    'service_execute', has_function_privilege('service_role', p.oid, 'EXECUTE')
  )) from functions f left join pg_proc p on p.oid = to_regprocedure(f.signature)),
  'storage_buckets', (select jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'public', b.public, 'file_size_limit', b.file_size_limit, 'allowed_mime_types', b.allowed_mime_types
  ) order by b.id) from storage.buckets b where b.id in ('Image','images','blog-images','certificate-images','company-logos','notes-pdfs','notes-thumbnails')),
  'legacy_storage_objects', (select jsonb_agg(jsonb_build_object(
    'bucket', bucket_id, 'count', objects, 'over_5_mib', oversized, 'mime_outside_allowlist', unlisted_type
  ) order by bucket_id) from (
    select o.bucket_id, count(*) as objects,
      count(*) filter (where case when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::numeric > 5242880 else false end) as oversized,
      count(*) filter (where nullif(o.metadata->>'mimetype', '') not in ('image/jpeg','image/png','image/webp','image/gif','image/svg+xml')) as unlisted_type
    from storage.objects o where o.bucket_id in ('Image','images') group by o.bucket_id
  ) counts)
) as inspection;
