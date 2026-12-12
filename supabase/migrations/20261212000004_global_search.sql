begin;

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create function public.uyarcha_search_text(parts text[]) returns text
language sql immutable parallel safe set search_path = pg_catalog
as $$ select lower(array_to_string(parts, ' ')) $$;

revoke all on function public.uyarcha_search_text(text[]) from public;
grant execute on function public.uyarcha_search_text(text[]) to anon, authenticated;

-- Install the same expression used by each legacy source. An existing pg_trgm
-- installation can live in a different schema.
do $$
declare trigram_schema text;
begin
  select n.nspname into strict trigram_schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';

  execute format($index$
    create index posts_global_search_idx on public.posts using gin
      (public.uyarcha_search_text(array[title, excerpt, seo_description, category] || coalesce(tags, '{}')) %I.gin_trgm_ops)
      where status in ('published', 'scheduled') and deleted is not true
  $index$, trigram_schema);

  execute format($index$
    create index jobs_global_search_idx on public.jobs using gin
      (public.uyarcha_search_text(array[title, company_name, role, description, location, employment_type, work_arrangement]) %I.gin_trgm_ops)
      where status = 'published'
  $index$, trigram_schema);

  execute format($index$
    create index certificates_global_search_idx on public.certificates using gin
      (public.uyarcha_search_text(array[title, issuer, description, coalesce(pricing_type, 'free')]) %I.gin_trgm_ops)
  $index$, trigram_schema);
end;
$$;

-- The live project may install global search before the Notes schema. Once the
-- view exists, use its published projection and include secondary placements.
create function public.uyarcha_search_note_candidates(p_pattern text)
returns table (
  id uuid, title text, description text, slug text, details text[], listed_at timestamptz, document text
)
language plpgsql stable security definer set search_path = pg_catalog
as $$
begin
  if to_regclass('public.public_notes') is null then return; end if;

  return query
  select n.id, n.title, left(n.description, 320), n.slug,
    array_remove(array[n.subject_name, n.subject_code, m.module_number, n.module_name,
      m.semester_number, n.branch_name, u.abbreviation], null),
    n.published_at, d.document
  from public.public_notes n
  left join public.universities u on u.slug = n.university_slug
  left join lateral (
    select string_agg(distinct concat_ws(' ', a.abbreviation, a.university_name, a.scheme_name, a.course_name,
      a.branch_name, 'Semester', a.semester_number, 'S' || a.semester_number), ' ') as location
    from public.note_curricula nc
    join public.study_catalog a on a.curriculum_id = nc.curriculum_subject_id
    where nc.note_id = n.id
  ) assignments on true
  cross join lateral (
    select case when n.module_number is not null then 'Module ' || n.module_number end as module_number,
      'S' || n.semester_number as semester_number
  ) m
  cross join lateral (
    select public.uyarcha_search_text(array[n.title, n.description, n.subject_name, n.subject_code, m.module_number,
      n.module_name, m.semester_number, 'Semester ' || n.semester_number, n.branch_name, n.university_name, u.abbreviation,
      n.category_name, n.scheme_name, n.course_name, assignments.location] || coalesce(n.tags, '{}')) as document
  ) d
  where n.published_at <= now() and d.document like p_pattern escape '!';
end;
$$;

revoke all on function public.uyarcha_search_note_candidates(text) from public;
grant execute on function public.uyarcha_search_note_candidates(text) to anon, authenticated;

create function public.global_search(
  p_query text,
  p_type text default 'all',
  p_limit integer default 12,
  p_offset integer default 0,
  p_suggestions boolean default false
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog
set timezone = 'UTC'
as $$
declare
  needle text := lower(btrim(regexp_replace(left(coalesce(p_query, ''), 120), '[[:space:]]+', ' ', 'g')));
  category text := case when p_type in ('articles', 'jobs', 'certificates', 'notes') then p_type else 'all' end;
  terms text[];
  pattern text;
  available_notes boolean := to_regclass('public.public_notes') is not null;
begin
  if length(needle) < 2 then
    return jsonb_build_object('items', '[]'::jsonb, 'counts',
      jsonb_build_object('all', 0, 'articles', 0, 'jobs', 0, 'certificates', 0, 'notes', 0),
      'notes_available', available_notes);
  end if;

  terms := string_to_array(needle, ' ');
  select '%' || replace(replace(replace(t.term, '!', '!!'), '%', '!%'), '_', '!_') || '%'
    into pattern from unnest(terms) t(term) order by length(t.term) desc, t.term limit 1;

  return (
    with candidates as (
      select 'articles'::text as type, p.id, p.title, left(coalesce(nullif(p.excerpt, ''), p.seo_description, ''), 320) as description,
        p.slug::text, array_remove(array[p.category] || coalesce(p.tags[1:5], '{}'), null) as details,
        p.publish_date::timestamptz as listed_at, d.document
      from public.posts p
      cross join lateral (
        select public.uyarcha_search_text(array[p.title, p.excerpt, p.seo_description, p.category] || coalesce(p.tags, '{}')) as document
      ) d
      where p.status in ('published', 'scheduled') and p.deleted is not true and p.publish_date <= now()
        and nullif(btrim(p.slug), '') is not null and d.document like pattern escape '!'

      union all

      select 'jobs', j.id, j.title, left(j.description, 320), null,
        array_remove(array[j.company_name, j.role, j.location, j.employment_type, j.work_arrangement], null),
        coalesce(j.published_at, j.created_at), d.document
      from public.jobs j
      cross join lateral (
        select public.uyarcha_search_text(array[j.title, j.company_name, j.role, j.description, j.location,
          j.employment_type, j.work_arrangement]) as document
      ) d
      where j.status = 'published' and (j.published_at is null or j.published_at <= now())
        and d.document like pattern escape '!'

      union all

      select 'certificates', c.id, c.title, left(coalesce(c.description, ''), 320), null,
        array_remove(array[c.issuer, case when c.pricing_type = 'paid' then 'Paid' else 'Free' end], null),
        c.created_at::timestamptz, d.document
      from public.certificates c
      cross join lateral (
        select public.uyarcha_search_text(array[c.title, c.issuer, c.description, coalesce(c.pricing_type, 'free')]) as document
      ) d
      -- The legacy certificates table has no publication flag.
      where (to_jsonb(c)->>'is_public') is distinct from 'false' and d.document like pattern escape '!'

      union all

      select 'notes', n.id, n.title, n.description, n.slug, n.details, n.listed_at, n.document
      from public.uyarcha_search_note_candidates(pattern) n
    ), matching as materialized (
      select type, id, title, description, slug, details, listed_at,
        case when lower(title) = needle then 12
          when starts_with(lower(title), needle) then 8
          when strpos(lower(title), needle) > 0 then 5
          when strpos(document, needle) > 0 then 2 else 0 end
        + ts_rank(to_tsvector('simple', document), plainto_tsquery('simple', needle)) as relevance
      from candidates c
      where not exists (select 1 from unnest(terms) q(term) where strpos(c.document, q.term) = 0)
    ), totals as (
      select jsonb_build_object(
        'all', count(*),
        'articles', count(*) filter (where type = 'articles'),
        'jobs', count(*) filter (where type = 'jobs'),
        'certificates', count(*) filter (where type = 'certificates'),
        'notes', count(*) filter (where type = 'notes')
      ) as counts from matching
    ), ranked as (
      select *, case when p_suggestions and category = 'all' then
        row_number() over (partition by type order by relevance desc, listed_at desc nulls last, id)
        else 0 end as group_rank
      from matching where category = 'all' or type = category
    ), results as (
      select type, id, title, description, slug, details, group_rank, relevance, listed_at
      from ranked
      order by group_rank, relevance desc, listed_at desc nulls last, type, id
      offset greatest(p_offset, 0)
      limit least(greatest(coalesce(p_limit, 12), 1), 24)
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'type', type, 'id', id, 'title', title, 'description', description, 'slug', slug, 'details', details
      ) order by group_rank, relevance desc, listed_at desc nulls last, type, id) from results), '[]'::jsonb),
      'counts', totals.counts,
      'notes_available', available_notes
    ) from totals
  );
end;
$$;

revoke all on function public.global_search(text, text, integer, integer, boolean) from public;
grant execute on function public.global_search(text, text, integer, integer, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
