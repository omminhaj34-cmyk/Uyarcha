begin;

-- A note may point to an existing subject placement, a partial curriculum,
-- or neither. Existing composite foreign keys still enforce subject matches.
alter table public.notes
  alter column subject_id drop not null,
  alter column primary_curriculum_id drop not null,
  alter column category_id drop not null,
  alter column author drop not null,
  alter column author drop default,
  alter column source drop not null,
  alter column source drop default,
  alter column distribution_rights drop not null,
  alter column distribution_rights drop default,
  alter column academic_year drop not null,
  alter column academic_year drop default,
  alter column exam_session drop not null,
  alter column exam_session drop default,
  alter column seo_title drop not null,
  alter column seo_title drop default,
  alter column seo_description drop not null,
  alter column seo_description drop default,
  alter column og_image drop not null,
  alter column og_image drop default,
  alter column canonical_url drop not null,
  alter column canonical_url drop default,
  add column university_id uuid references public.universities on delete restrict,
  add column scheme_id uuid references public.schemes on delete restrict,
  add column course_id uuid references public.courses on delete restrict,
  add column branch_id uuid references public.branches on delete restrict,
  add column semester_id uuid references public.semesters on delete restrict,
  add constraint notes_academic_scope_check check (
    num_nonnulls(university_id, scheme_id, course_id, branch_id, semester_id, primary_curriculum_id) <= 1
  ),
  add constraint notes_academic_subject_check check (
    subject_id is not null or (primary_curriculum_id is null and module_id is null)
  ),
  drop constraint notes_publication_check,
  add constraint notes_publication_check check (
    status <> 'published' or (published_at is not null
      and (external_url is not null or (file_id is not null and file_path is not null)))
  );

create index notes_university_idx on public.notes (university_id) where university_id is not null;
create index notes_scheme_idx on public.notes (scheme_id) where scheme_id is not null;
create index notes_course_idx on public.notes (course_id) where course_id is not null;
create index notes_branch_idx on public.notes (branch_id) where branch_id is not null;
create index notes_semester_idx on public.notes (semester_id) where semester_id is not null;

create or replace view public.public_notes as
select n.id, n.title, n.slug::text, n.description, n.content, n.tags, n.subject_id, n.primary_curriculum_id, n.category_id,
  u.slug::text as university_slug, u.name as university_name, s.slug::text as scheme_slug, s.name as scheme_name,
  c.slug::text as course_slug, c.name as course_name, b.slug::text as branch_slug, b.name as branch_name,
  se.number as semester_number, sub.slug::text as subject_slug, sub.code as subject_code, sub.name as subject_name,
  cat.name as category_name, cat.kind as category_kind, m.number as module_number, m.name as module_name,
  nullif(n.author, '') as author, nullif(n.academic_year, '') as academic_year, nullif(n.exam_session, '') as exam_session,
  coalesce(nullif(n.seo_title, ''), left(n.title, 100)) as seo_title,
  coalesce(nullif(n.seo_description, ''), left(n.description, 320)) as seo_description, nullif(n.og_image, '') as og_image,
  coalesce(nullif(n.canonical_url, ''), 'https://uyarcha.tech/notes/resource/' || n.slug || '/') as canonical_url,
  n.allow_index, n.is_featured, false as allow_download, false as has_thumbnail,
  n.file_size, n.view_count, n.download_count, n.published_at, n.updated_at, n.external_url
from public.notes n
left join public.curriculum_subjects cs on cs.id = n.primary_curriculum_id
left join public.semesters se on se.id = coalesce(cs.semester_id, n.semester_id)
left join public.branches b on b.id = coalesce(se.branch_id, n.branch_id)
left join public.courses c on c.id = coalesce(b.course_id, n.course_id)
left join public.schemes s on s.id = coalesce(c.scheme_id, n.scheme_id)
left join public.subjects sub on sub.id = n.subject_id
left join public.universities u on u.id = coalesce(s.university_id, n.university_id, sub.university_id)
left join public.note_categories cat on cat.id = n.category_id
left join public.modules m on m.id = n.module_id
where n.status = 'published' and n.published_at <= now();

create or replace view public.cms_notes_with_context with (security_invoker = true) as
select n.id, n.title, n.slug::text, n.description, n.subject_id, n.primary_curriculum_id, n.category_id, n.module_id,
  n.file_size, n.view_count, n.download_count, n.status, n.created_at, n.updated_at, n.published_at,
  n.review_requested_at, n.created_by, n.file_path, n.file_id,
  u.name as university_name, s.name as scheme_name, b.name as branch_name, se.number as semester_number, sub.code as subject_code,
  cat.name as category_name, m.number as module_number, n.external_url,
  u.id as university_id, s.id as scheme_id, c.id as course_id, b.id as branch_id, se.id as semester_id,
  n.content, n.tags, n.author, n.source, n.distribution_rights, n.academic_year, n.exam_session,
  n.seo_title, n.seo_description, n.og_image, n.canonical_url, n.allow_index, n.is_featured,
  array(select nc.curriculum_subject_id from public.note_curricula nc where nc.note_id = n.id order by nc.curriculum_subject_id) as placements
from public.notes n
left join public.curriculum_subjects cs on cs.id = n.primary_curriculum_id
left join public.semesters se on se.id = coalesce(cs.semester_id, n.semester_id)
left join public.branches b on b.id = coalesce(se.branch_id, n.branch_id)
left join public.courses c on c.id = coalesce(b.course_id, n.course_id)
left join public.schemes s on s.id = coalesce(c.scheme_id, n.scheme_id)
left join public.subjects sub on sub.id = n.subject_id
left join public.universities u on u.id = coalesce(s.university_id, n.university_id, sub.university_id)
left join public.note_categories cat on cat.id = n.category_id
left join public.modules m on m.id = n.module_id;

create function public.cms_curriculum_options(p_level text, p_parent uuid default null)
returns table (id uuid, label text, code text, curriculum_id uuid)
language sql stable set search_path = pg_catalog as $$
  select id, name, null::text, null::uuid from public.universities where p_level = 'university'
  union all select id, name, null, null from public.schemes where p_level = 'scheme' and university_id = p_parent
  union all select id, name, null, null from public.courses where p_level = 'course' and scheme_id = p_parent
  union all select id, name, null, null from public.branches where p_level = 'branch' and course_id = p_parent
  union all select id, 'S' || number, null, null from public.semesters where p_level = 'semester' and branch_id = p_parent
  union all select id, name, code, null from public.subjects where p_level = 'university_subject' and university_id = p_parent
  union all select s.id, s.name, s.code, cs.id
    from public.curriculum_subjects cs join public.subjects s on s.id = cs.subject_id
    where p_level = 'subject' and cs.semester_id = p_parent;
$$;
revoke all on function public.cms_curriculum_options(text, uuid) from public, anon, authenticated;
grant execute on function public.cms_curriculum_options(text, uuid) to authenticated;

create function public.cms_slug_from_title(p_title text, p_fallback text) returns text
language sql immutable strict set search_path = pg_catalog as $$
  select case when slug = '' then p_fallback
    when slug ~ '^(con|prn|aux|nul|com[1-9]|lpt[1-9])$' then slug || '-' || p_fallback
    else slug end
  from (select rtrim(left(btrim(regexp_replace(lower(regexp_replace(normalize(p_title, NFKD), U&'[\0300-\036f]', '', 'g')),
    '[^a-z0-9]+', '-', 'g'), '-'), 120), '-') as slug) base;
$$;
revoke all on function public.cms_slug_from_title(text, text) from public, anon, authenticated;

create function public.cms_add_note_subject(p_university uuid, p_semester uuid default null, p_subject uuid default null,
  p_name text default null, p_code text default null)
returns table (id uuid, label text, code text, curriculum_id uuid)
language plpgsql security definer set search_path = pg_catalog as $$
declare
  chosen public.subjects;
  placement uuid;
  subject_name text := btrim(p_name);
  subject_code text := upper(btrim(p_code));
begin
  if not public.cms_can_edit() then raise exception 'Only editors can manage subjects' using errcode = '42501'; end if;
  if p_subject is not null then
    select * into chosen from public.subjects s where s.id = p_subject and s.university_id = p_university;
    if not found then raise exception 'Choose a subject from the selected university' using errcode = '23514'; end if;
  else
    if subject_name is null or length(subject_name) not between 1 and 200
      or subject_code is null or subject_code !~ '^[A-Z0-9][A-Z0-9 .&/-]{0,39}$' then
      raise exception 'Enter a subject name and a valid subject code' using errcode = '23514';
    end if;
    select * into chosen from public.subjects s where s.university_id = p_university
      and s.code = subject_code and lower(s.name) = lower(subject_name) order by s.id limit 1;
    if not found then
      insert into public.subjects as s (university_id, name, code, slug)
      values (p_university, subject_name, subject_code,
        public.cms_slug_from_title(left(subject_name, 75) || ' ' || subject_code, 'subject'))
      on conflict (university_id, slug) do nothing returning s.* into chosen;
      if not found then
        select * into chosen from public.subjects s where s.university_id = p_university
          and s.code = subject_code and lower(s.name) = lower(subject_name) order by s.id limit 1;
        if not found then raise exception 'A subject with this URL already exists. Choose the existing subject or use a different name or code.' using errcode = '23505'; end if;
      end if;
    end if;
  end if;
  if p_semester is not null then
    insert into public.curriculum_subjects as cs (semester_id, subject_id) values (p_semester, chosen.id)
    on conflict (semester_id, subject_id) do nothing returning cs.id into placement;
    if placement is null then
      select cs.id into strict placement from public.curriculum_subjects cs where cs.semester_id = p_semester and cs.subject_id = chosen.id;
    end if;
  end if;
  return query select chosen.id, chosen.name, chosen.code, placement;
end;
$$;
revoke all on function public.cms_add_note_subject(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.cms_add_note_subject(uuid, uuid, uuid, text, text) to authenticated;

-- Extract searchable text and reject empty Quill markup. HTML is sanitized by
-- the editor and at HTML rendering boundaries. This function returns text.
create function public.cms_note_text(p_html text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(p_html, ''),
    '<(script|style|template|iframe|noscript|svg|math)\y[^>]*>.*?</\1[[:space:]]*>|<!--.*?-->', ' ', 'gis'),
    '<[^>]*>', ' ', 'g'), '&(?:nbsp|ensp|emsp|thinsp|zwnj|zwj|ZeroWidthSpace|#0*(?:9|10|13|32|160|820[3-5]|65279)|#x0*(?:9|a|d|20|a0|200[b-d]|feff));', ' ', 'gi'),
    U&'[[:space:]\00a0\2000-\200d\202f\205f\3000\feff]+', ' ', 'g'));
$$;
revoke all on function public.cms_note_text(text) from public, anon, authenticated;

create function public.cms_validate_note_content(p_title text, p_description text, p_content text, p_link text) returns void
language plpgsql immutable set search_path = pg_catalog as $$
begin
  if coalesce(length(btrim(p_title)), 0) not between 3 and 200 or p_title !~ '[^[:space:]]' then
    raise exception 'Enter a note title with 3 to 200 characters' using errcode = '23514';
  end if;
  if coalesce(length(btrim(p_description)), 0) not between 1 and 600 or p_description !~ '[^[:space:]]' then
    raise exception 'Enter a short description of up to 600 characters' using errcode = '23514';
  end if;
  if octet_length(p_content) > 120000 or public.cms_note_text(p_content) = '' then
    raise exception 'Enter rich text content of up to 120 KB' using errcode = '23514';
  end if;
  if p_link is null then raise exception 'Enter a valid Google Drive link' using errcode = '22023'; end if;
end;
$$;
revoke all on function public.cms_validate_note_content(text, text, text, text) from public, anon, authenticated;

create or replace function public.cms_note_fields() returns trigger
language plpgsql set search_path = pg_catalog as $$
declare
  scope_university uuid;
begin
  if tg_op = 'UPDATE' and
    (to_jsonb(new) - array['view_count','download_count','created_by']) =
    (to_jsonb(old) - array['view_count','download_count','created_by']) then
    return new;
  end if;
  if new.external_url is not null then
    new.external_url := public.normalize_drive_link(new.external_url);
    if new.external_url is null then raise exception 'Enter a valid Google Drive link' using errcode = '22023'; end if;
  end if;
  if new.subject_id is not null and new.primary_curriculum_id is null then
    select coalesce(s.university_id, new.university_id) into scope_university
    from (values (new.semester_id)) scope(semester_id)
    left join public.semesters se on se.id = scope.semester_id
    left join public.branches b on b.id = coalesce(se.branch_id, new.branch_id)
    left join public.courses c on c.id = coalesce(b.course_id, new.course_id)
    left join public.schemes s on s.id = coalesce(c.scheme_id, new.scheme_id);
    if scope_university is not null and not exists (
      select 1 from public.subjects s where s.id = new.subject_id and s.university_id = scope_university
    ) then raise exception 'Choose a subject from the selected university' using errcode = '23514'; end if;
  end if;
  new.updated_at := clock_timestamp();
  new.search_document := to_tsvector('simple', concat_ws(' ', new.title, new.description,
    public.cms_note_text(new.content), array_to_string(new.tags, ' ')));
  return new;
end;
$$;

create or replace function public.cms_save_note(p_note jsonb, p_curricula uuid[] default '{}', p_expected timestamptz default null)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  incoming public.notes;
  previous public.notes;
  actor_role text := public.cms_role();
  actor uuid := auth.uid();
  saved_id uuid;
  slug_base text;
  slug_suffix text;
  slug_attempt integer := 1;
  automatic_slug boolean;
  violated_constraint text;
begin
  if actor_role is null then raise exception 'CMS access requires MFA' using errcode = '42501'; end if;
  incoming := jsonb_populate_record(null::public.notes, p_note - 'slug');
  incoming.status := coalesce(incoming.status, 'draft');
  if actor_role = 'contributor' and (incoming.status <> 'draft' or coalesce(incoming.is_featured, false)) then
    raise exception 'Contributors can only save drafts' using errcode = '42501';
  end if;
  if cardinality(p_curricula) > 50 then raise exception 'Choose at most 50 additional placements' using errcode = '22023'; end if;

  if incoming.id is not null then
    select * into previous from public.notes n where n.id = incoming.id for update;
    if not found or (actor_role = 'contributor' and (previous.created_by is distinct from actor or previous.status <> 'draft')) then
      raise exception 'This note cannot be edited by this account' using errcode = '42501';
    end if;
    if previous.updated_at is distinct from p_expected then
      raise exception 'This note changed since it was opened. Reload before saving.' using errcode = '40001';
    end if;
    delete from public.note_curricula where note_id = previous.id;
  end if;
  saved_id := coalesce(previous.id, gen_random_uuid());

  incoming.title := regexp_replace(incoming.title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  incoming.description := regexp_replace(incoming.description, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  incoming.external_url := public.normalize_drive_link(incoming.external_url);
  perform public.cms_validate_note_content(incoming.title, incoming.description, incoming.content, incoming.external_url);

  slug_base := case when p_note ? 'slug' then nullif(btrim(p_note->>'slug'), '') else previous.slug end;
  automatic_slug := slug_base is null;
  slug_base := coalesce(slug_base, public.cms_slug_from_title(incoming.title, 'note'));
  if slug_base !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(slug_base) > 120
    or slug_base ~ '^(con|prn|aux|nul|com[1-9]|lpt[1-9])$' then
    raise exception 'Use a URL slug with lowercase letters, numbers, and single hyphens' using errcode = '23514';
  end if;

  if incoming.status = 'published' and (incoming.published_at is null or incoming.published_at <= now()) then
    incoming.published_at := case when previous.status = 'published' and previous.published_at <= now()
      then previous.published_at else now() end;
  end if;
  loop
    slug_suffix := case when slug_attempt = 1 then '' else '-' || slug_attempt end;
    incoming.slug := rtrim(left(slug_base, 120 - length(slug_suffix)), '-') || slug_suffix;
    begin
      insert into public.notes (
        id, title, slug, description, content, tags, subject_id, primary_curriculum_id, module_id, category_id,
        university_id, scheme_id, course_id, branch_id, semester_id, external_url, author, source, distribution_rights,
        academic_year, exam_session, seo_title, seo_description, og_image, canonical_url, allow_index, status,
        is_featured, created_by, published_at, review_requested_at
      ) values (
        saved_id, incoming.title, incoming.slug, incoming.description, incoming.content, coalesce(incoming.tags, '{}'),
        incoming.subject_id, incoming.primary_curriculum_id, incoming.module_id, incoming.category_id,
        incoming.university_id, incoming.scheme_id, incoming.course_id, incoming.branch_id, incoming.semester_id,
        incoming.external_url, nullif(btrim(incoming.author), ''), nullif(btrim(incoming.source), ''),
        nullif(btrim(incoming.distribution_rights), ''), nullif(btrim(incoming.academic_year), ''), nullif(btrim(incoming.exam_session), ''),
        nullif(btrim(incoming.seo_title), ''), nullif(btrim(incoming.seo_description), ''), nullif(btrim(incoming.og_image), ''),
        nullif(btrim(incoming.canonical_url), ''), coalesce(incoming.allow_index, true), incoming.status,
        coalesce(incoming.is_featured, false), case when previous.id is null then actor else previous.created_by end,
        incoming.published_at, case when incoming.status = 'draft' then previous.review_requested_at end
      ) on conflict (id) do update set
        title = excluded.title, slug = excluded.slug, description = excluded.description, content = excluded.content, tags = excluded.tags,
        subject_id = excluded.subject_id, primary_curriculum_id = excluded.primary_curriculum_id, module_id = excluded.module_id,
        category_id = excluded.category_id, university_id = excluded.university_id, scheme_id = excluded.scheme_id,
        course_id = excluded.course_id, branch_id = excluded.branch_id, semester_id = excluded.semester_id,
        external_url = excluded.external_url, author = excluded.author, source = excluded.source,
        distribution_rights = excluded.distribution_rights, academic_year = excluded.academic_year, exam_session = excluded.exam_session,
        seo_title = excluded.seo_title, seo_description = excluded.seo_description, og_image = excluded.og_image,
        canonical_url = excluded.canonical_url, allow_index = excluded.allow_index, status = excluded.status,
        is_featured = excluded.is_featured, published_at = excluded.published_at,
        review_requested_at = excluded.review_requested_at, updated_at = clock_timestamp();
      exit;
    exception when unique_violation then
      get stacked diagnostics violated_constraint = constraint_name;
      case violated_constraint
        when 'notes_slug_key' then
          if not automatic_slug then raise exception 'This URL slug is already used by another note' using errcode = '23505'; end if;
          slug_attempt := slug_attempt + 1;
        when 'notes_drive_resource_id_idx' then
          raise exception 'This Google Drive resource is already in Notes. Edit the existing entry or assign it to another curriculum.' using errcode = '23505';
        else raise;
      end case;
    end;
  end loop;

  if incoming.subject_id is null and exists (select 1 from unnest(p_curricula) placement where placement is not null) then
    raise exception 'Choose a subject to attach additional curricula' using errcode = '23514';
  end if;
  insert into public.note_curricula (note_id, curriculum_subject_id, subject_id)
  select saved_id, placement, incoming.subject_id
  from (select incoming.primary_curriculum_id as placement union select unnest(p_curricula)) placements
  where placement is not null;
  return saved_id;
end;
$$;

create or replace function public.cms_note_action(p_ids uuid[], p_action text)
returns uuid[] language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor_role text := public.cms_role();
  affected integer;
  selected_count integer := (select count(distinct x) from unnest(p_ids) x);
begin
  if actor_role is null or p_action is null
    or p_action not in ('publish', 'unpublish', 'archive', 'delete', 'review')
    or (actor_role = 'contributor' and p_action <> 'review')
    or (p_action = 'delete' and actor_role <> 'super_admin') then
    raise exception 'You do not have permission for this action' using errcode = '42501';
  end if;
  if selected_count not between 1 and 100 then raise exception 'Select between 1 and 100 notes' using errcode = '22023'; end if;

  perform id from public.notes where id = any(p_ids) order by id for update;
  if p_action = 'delete' then
    delete from public.notes where id = any(p_ids);
  elsif p_action = 'review' then
    update public.notes set review_requested_at = now()
    where id = any(p_ids) and status = 'draft'
      and (actor_role <> 'contributor' or created_by = auth.uid());
  else
    if p_action = 'publish' then
      perform public.cms_validate_note_content(title, description, content, external_url)
      from public.notes where id = any(p_ids);
    end if;
    update public.notes set
      status = case p_action when 'publish' then 'published' when 'archive' then 'archived' else 'draft' end,
      published_at = case when p_action = 'publish' then
        case when status = 'published' or published_at > now() then coalesce(published_at, now()) else now() end
        else null end,
      review_requested_at = null
    where id = any(p_ids);
  end if;
  get diagnostics affected = row_count;
  if affected <> selected_count then raise exception 'One or more selected notes are unavailable' using errcode = '42501'; end if;
  return '{}'::uuid[];
end;
$$;

create or replace function public.study_resource_page(p_filters jsonb, p_query text, p_kind text, p_module integer default null,
  p_offset integer default 0, p_limit integer default 12)
returns setof public.public_notes
language sql stable security definer set search_path = pg_catalog as $$
  with query as (
    select lower(btrim(regexp_replace(left(coalesce(p_query, ''), 120), '[[:space:]]+', ' ', 'g'))) as term
  ), matching_placements as (
    select curriculum_id from public.study_matches(p_filters) where curriculum_id is not null
  )
  select p.* from public.public_notes p join public.notes n on n.id = p.id cross join query q
  where (nullif(p_kind, '') is null or p.category_kind = p_kind)
    and (p_module is null or p.module_number = p_module)
    and (
      ((p_filters->>'university' is null or p.university_slug = p_filters->>'university')
        and (p_filters->>'scheme' is null or p.scheme_slug = p_filters->>'scheme')
        and (p_filters->>'course' is null or p.course_slug = p_filters->>'course')
        and (p_filters->>'branch' is null or p.branch_slug = p_filters->>'branch')
        and (p_filters->>'semester' is null or p.semester_number::text = p_filters->>'semester')
        and (p_filters->>'subject' is null or p.subject_slug = p_filters->>'subject'))
      or exists (
        select 1 from public.note_curricula nc join matching_placements a on a.curriculum_id = nc.curriculum_subject_id
        where nc.note_id = p.id
      )
    )
    and (q.term = '' or n.search_document @@ plainto_tsquery('simple', q.term)
      or not exists (
        select 1 from unnest(string_to_array(q.term, ' ')) word
        where strpos(lower(concat_ws(' ', p.title, p.description, public.cms_note_text(p.content), p.subject_name, p.subject_code,
          case when p.module_number is not null then 'Module ' || p.module_number end, p.module_name,
          p.category_name, p.university_name, p.branch_name, array_to_string(p.tags, ' '))), word) = 0
      ))
  order by p.is_featured desc, p.published_at desc, p.id
  offset greatest(0, coalesce(p_offset, 0)) limit least(51, greatest(1, coalesce(p_limit, 12)));
$$;

create or replace function public.uyarcha_search_note_candidates(p_pattern text)
returns table (id uuid, title text, description text, slug text, details text[], listed_at timestamptz, document text)
language sql stable security definer set search_path = pg_catalog as $$
  select n.id, n.title, left(n.description, 320), n.slug,
    array_remove(array[n.subject_name, n.subject_code, m.module_number, n.module_name,
      m.semester_number, n.branch_name, u.abbreviation], null),
    n.published_at, d.document
  from public.public_notes n
  left join public.universities u on u.slug = n.university_slug
  left join lateral (
    select string_agg(distinct concat_ws(' ', a.abbreviation, a.university_name, a.scheme_name, a.course_name,
      a.branch_name, 'Semester', a.semester_number, 'S' || a.semester_number), ' ') as location
    from public.note_curricula nc join public.study_catalog a on a.curriculum_id = nc.curriculum_subject_id
    where nc.note_id = n.id
  ) assignments on true
  cross join lateral (
    select 'Module ' || n.module_number as module_number, 'S' || n.semester_number as semester_number
  ) m
  cross join lateral (
    select public.uyarcha_search_text(array[n.title, n.description, public.cms_note_text(n.content), n.subject_name, n.subject_code,
      m.module_number, n.module_name, m.semester_number, 'Semester ' || n.semester_number, n.branch_name, n.university_name,
      u.abbreviation, n.category_name, n.scheme_name, n.course_name, assignments.location] || n.tags) as document
  ) d
  where d.document like p_pattern escape '!';
$$;

create or replace view public.study_index as
with eligible as (
  select n.id, n.slug::text, n.updated_at from public.public_notes n
  where n.allow_index and n.canonical_url = 'https://uyarcha.tech/notes/resource/' || n.slug || '/'
    and exists (select 1 from public.site_settings where id = 1 and notes_index_enabled)
), study_paths as (
  select '/notes/' || a.university_slug || '/' as university_path,
    '/notes/' || a.university_slug || '/' || a.scheme_slug || '/' as scheme_path,
    '/notes/' || a.university_slug || '/' || a.scheme_slug || '/course/' || a.course_slug || '/' as course_path,
    (case when a.course_slug = 'btech'
      then '/notes/' || a.university_slug || '/' || a.scheme_slug || '/'
      else '/notes/' || a.university_slug || '/' || a.scheme_slug || '/course/' || a.course_slug || '/' end)
      || a.branch_slug || '/s' || a.semester_number || '/' as semester_path,
    a.subject_slug, e.updated_at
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

-- A category-less note can still contribute to an assigned subject's count.
create or replace function public.study_subjects(p_filters jsonb, p_query text, p_kind text, p_offset integer, p_limit integer)
returns table (
  curriculum_id uuid, university_slug text, university_name text, scheme_slug text, scheme_name text,
  course_slug text, course_name text, branch_slug text, branch_name text, semester_number smallint,
  subject_id uuid, subject_slug text, subject_name text, subject_code text, subject_description text,
  module_count integer, resource_count bigint
)
language sql stable security definer set search_path = pg_catalog as $$
  with terms as (
    select lower(btrim(left(coalesce(p_query, ''), 120))) as value
  ), resources as (
    select link.curriculum_subject_id, link.note_id
    from public.notes n left join public.note_categories c on c.id = n.category_id
    join public.subjects subject on subject.id = n.subject_id
    join public.note_curricula link on link.note_id = n.id
    cross join terms q
    where n.status = 'published' and n.published_at <= now()
      and (nullif(p_kind, '') is null or c.kind = p_kind)
      and (q.value = '' or n.search_document @@ plainto_tsquery('simple', q.value)
        or strpos(lower(n.title), q.value) > 0 or strpos(lower(n.description), q.value) > 0
        or strpos(lower(subject.name), q.value) > 0 or strpos(lower(subject.code), q.value) > 0)
  )
  select a.curriculum_id, a.university_slug, a.university_name, a.scheme_slug, a.scheme_name,
    a.course_slug, a.course_name, a.branch_slug, a.branch_name, a.semester_number,
    a.subject_id, a.subject_slug, a.subject_name, a.subject_code, a.subject_description, a.module_count,
    count(r.note_id) as resource_count
  from public.study_matches(p_filters) a
  cross join terms q
  left join resources r on r.curriculum_subject_id = a.curriculum_id
  where a.curriculum_id is not null and (
    r.note_id is not null or (nullif(p_kind, '') is null and (
      q.value = '' or strpos(lower(a.subject_name), q.value) > 0
      or strpos(lower(a.subject_code), q.value) > 0 or strpos(lower(a.subject_description), q.value) > 0
    ))
  )
  group by a.curriculum_id, a.university_slug, a.university_name, a.scheme_slug, a.scheme_name,
    a.course_slug, a.course_name, a.branch_slug, a.branch_name, a.semester_number,
    a.subject_id, a.subject_slug, a.subject_name, a.subject_code, a.subject_description, a.module_count
  order by count(r.note_id) desc, a.subject_name, a.curriculum_id
  offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 51);
$$;

notify pgrst, 'reload schema';
commit;
