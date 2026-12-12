begin;

create function public.cms_academic_options(p_table text)
returns table (id uuid, label text)
language sql stable set search_path = pg_catalog, public as $$
  select distinct option.id, option.label
  from public.study_catalog a cross join lateral (values
    ('universities', a.university_id, a.university_name),
    ('schemes', a.scheme_id, a.abbreviation || ' · ' || a.scheme_name),
    ('courses', a.course_id, a.abbreviation || ' · ' || a.scheme_name || ' · ' || a.course_name),
    ('branches', a.branch_id, a.abbreviation || ' · ' || a.scheme_name || ' · ' || a.course_name || ' · ' || a.branch_name)
  ) as option(name, id, label)
  where option.name = p_table and option.id is not null
  union all
  select s.id, u.abbreviation || ' · ' || s.code || ' · ' || s.name
  from public.subjects s join public.universities u on u.id = s.university_id
  where p_table = 'subjects'
  order by label, id;
$$;
revoke all on function public.cms_academic_options(text) from public;
grant execute on function public.cms_academic_options(text) to authenticated;

create view public.study_index as
with eligible as (
  select n.id, n.slug::text, n.updated_at
  from public.notes n
  where n.status = 'published' and n.published_at <= now() and n.allow_index
    and (n.canonical_url = '' or n.canonical_url = 'https://uyarcha.tech/notes/resource/' || n.slug || '/')
    and exists (select 1 from public.site_settings where id = 1 and notes_index_enabled)
), study_paths as (
  select '/notes/' || a.university_slug || '/' as university_path,
    '/notes/' || a.university_slug || '/' || a.scheme_slug || '/' as scheme_path,
    '/notes/' || a.university_slug || '/' || a.scheme_slug || '/course/' || a.course_slug || '/' as course_path,
    (case when a.course_slug = 'btech'
      then '/notes/' || a.university_slug || '/' || a.scheme_slug || '/'
      else '/notes/' || a.university_slug || '/' || a.scheme_slug || '/course/' || a.course_slug || '/' end)
      || a.branch_slug || '/s' || a.semester_number || '/' as semester_path,
    a.subject_slug,
    e.updated_at
  from eligible e join public.note_curricula link on link.note_id = e.id
  join public.study_catalog a on a.curriculum_id = link.curriculum_subject_id
), urls as (
  select '/notes/resource/' || slug || '/' as path, updated_at from eligible
  union all
  select path, p.updated_at from study_paths p
  cross join lateral (values (p.university_path), (p.scheme_path), (p.course_path),
    (p.semester_path), (p.semester_path || p.subject_slug || '/')) q(path)
)
select path, max(updated_at) as updated_at from urls group by path;
revoke all on public.study_index from public, anon, authenticated;
grant select on public.study_index to anon, authenticated, service_role;

commit;
