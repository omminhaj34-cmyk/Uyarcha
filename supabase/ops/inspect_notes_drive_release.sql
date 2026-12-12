-- Read-only preflight and postflight for the Drive Notes release.
select
  to_regclass('supabase_migrations.schema_migrations')::text as migration_ledger,
  to_regprocedure('public.cms_role()') is not null as profile_20261211235959,
  to_regclass('public.notes') is not null and to_regclass('public.admin_activity_logs') is not null as schema_20261212000000,
  to_regprocedure('public.cms_save_note(jsonb,uuid[],timestamptz)') is not null
    and to_regclass('public.public_notes') is not null as workflows_20261212000001,
  to_regprocedure('public.cms_dashboard()') is not null and to_regprocedure('public.cms_analytics()') is not null as reporting_20261212000002,
  to_regclass('public.study_index') is not null and to_regprocedure('public.cms_academic_options(text)') is not null as discovery_20261212000003,
  to_regprocedure('public.global_search(text,text,integer,integer,boolean)') is not null as search_20261212000004,
  to_regprocedure('public.cms_finish_media_removal(uuid,uuid)') is not null as audit_20261212000005,
  to_regprocedure('public.study_resource_page(jsonb,text,text,integer,integer,integer)') is not null as drive_20261212000006,
  to_regclass('public.notes_drive_resource_id_idx') is not null as unique_drive_resource,
  to_regclass('public.categories') is not null as historical_categories,
  to_regclass('public.post_tags') is not null as historical_post_tags,
  has_function_privilege('anon', 'public.public_note_asset(text,text)', 'EXECUTE') as anon_pdf_signing_lookup,
  (select relrowsecurity from pg_class where oid = 'public.notes'::regclass) as notes_rls,
  (select count(*) from public.notes) as notes,
  (select count(*) from public.notes where status = 'published') as published_notes,
  (select count(*) from storage.objects where bucket_id in ('notes-pdfs','notes-thumbnails')) as legacy_note_objects,
  (select array_agg(kind order by kind) from public.note_categories) as resource_types;
