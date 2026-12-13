-- Read-only inspection of the installed Notes migration state.
with definitions as (
  select coalesce(pg_get_functiondef(to_regprocedure('public.cms_save_note(jsonb,uuid[],timestamptz)')), '') as save_rpc,
    coalesce(pg_get_functiondef(to_regprocedure('public.cms_note_action(uuid[],text)')), '') as action_rpc,
    coalesce((select pg_get_constraintdef(oid) from pg_constraint
      where conrelid = to_regclass('public.notes') and conname = 'notes_publication_check'), '') as publication_check
), schema_flags as (
  select to_regprocedure('public.normalize_drive_link(text)') is not null as drive_notes_ready,
    to_regprocedure('public.cms_add_note_subject(uuid,uuid,uuid,text,text)') is not null as optional_metadata_ready,
    strpos(save_rpc, 'requested_slug') > 0 as slug_safety_ready,
    strpos(save_rpc, 'editor_payload') > 0 as publication_migration_installed,
    position('distribution rights' in save_rpc || action_rpc) > 0
      or position('distribution_rights' in publication_check) > 0 as legacy_rights_gate,
    array(select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'notes' and is_nullable = 'NO'
        and column_name in (
          'author', 'source', 'distribution_rights', 'subject_id', 'primary_curriculum_id', 'category_id', 'module_id',
          'university_id', 'scheme_id', 'course_id', 'branch_id', 'semester_id', 'academic_year', 'exam_session',
          'seo_title', 'seo_description', 'og_image', 'canonical_url', 'published_at'
        ) order by column_name) as required_optional_columns
  from definitions
)
select case
    when not drive_notes_ready then null
    when publication_migration_installed then '20261213000002'
    when slug_safety_ready then '20261213000001'
    when optional_metadata_ready then '20261213000000'
    else '20261212000006'
  end as installed_version,
  legacy_rights_gate, required_optional_columns,
  publication_migration_installed and optional_metadata_ready and slug_safety_ready
    and not legacy_rights_gate and cardinality(required_optional_columns) = 0 as publication_validation_ready
from schema_flags;
