begin;

alter table public.notes add column external_url text;

-- Keep this allowlist aligned with src/lib/driveLink.ts. Only the resource ID
-- and the optional Drive resource key survive normalization.
create function public.normalize_drive_link(p_url text) returns text
language plpgsql immutable strict parallel safe set search_path = pg_catalog as $function$
declare
  input text := regexp_replace(p_url, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  parts text[];
  found_path text[];
  link text;
  resource_key text;
begin
  if length(input) > 2048 then return null; end if;
  parts := regexp_match(input, $pattern$^https://(drive\.google\.com|docs\.google\.com)(/[^?#[:space:]\\]*)(?:\?([^#[:space:]\\]*))?(?:#[^[:space:]\\]*)?$$pattern$, 'i');
  if parts is null then return null; end if;
  if lower(parts[1]) = 'drive.google.com' then
    found_path := regexp_match(parts[2], '^/drive/(?:u/[0-9]+/)?folders/([A-Za-z0-9_-]{1,200})/?$');
    if found_path is not null then
      link := 'https://drive.google.com/drive/folders/' || found_path[1];
    else
      found_path := regexp_match(parts[2], '^/file/(?:u/[0-9]+/)?d/([A-Za-z0-9_-]{1,200})(?:/(?:view|preview|edit))?/?$');
      if found_path is null and parts[2] ~ '^/(?:open|uc)/?$' then
        found_path := regexp_match(parts[3], '(?:^|&)id=([A-Za-z0-9_-]{1,200})(?:&|$)');
      end if;
      link := 'https://drive.google.com/file/d/' || found_path[1] || '/view';
    end if;
  else
    found_path := regexp_match(parts[2], '^/(document|spreadsheets|presentation)/(?:u/[0-9]+/)?d/([A-Za-z0-9_-]{1,200})(?:/(?:view|preview|edit))?/?$');
    link := 'https://docs.google.com/' || found_path[1] || '/d/' || found_path[2] || '/view';
  end if;
  resource_key := (regexp_match(parts[3], '(?:^|&)resourcekey=([A-Za-z0-9_-]{1,200})(?:&|$)'))[1];
  return link || coalesce('?resourcekey=' || resource_key, '');
end;
$function$;
revoke all on function public.normalize_drive_link(text) from public, anon, authenticated;

alter table public.notes add constraint notes_drive_link_check check (
  external_url is null or (public.normalize_drive_link(external_url) is not null and external_url = public.normalize_drive_link(external_url))
);

-- Existing published PDF-backed records retain their publication, attachment
-- metadata, and URLs on Uyarcha. New CMS publication requires a Drive link.
alter table public.notes drop constraint notes_check;
alter table public.notes add constraint notes_publication_check check (
  status <> 'published' or (
    published_at is not null and length(btrim(distribution_rights)) > 0
    and (external_url is not null or (file_id is not null and file_path is not null))
  )
);

create unique index notes_drive_resource_id_idx on public.notes (
  (substring(external_url from '/(?:d|folders)/([A-Za-z0-9_-]+)'))
) where external_url is not null;
create index notes_public_resource_page_idx on public.notes (is_featured desc, published_at desc, id)
  where status = 'published';

alter table public.note_categories drop constraint note_categories_kind_check;
alter table public.note_categories add constraint note_categories_kind_check
  check (kind in ('notes', 'pyq', 'important', 'revision', 'syllabus', 'textbooks', 'other'));
insert into public.note_categories (name, slug, kind) values ('Textbooks', 'textbooks', 'textbooks')
on conflict (slug) do nothing;

alter table public.site_settings alter column notes_intro set default
  'Find course notes, previous question papers, textbooks, and other study resources by university, branch, and semester.';
update public.site_settings set notes_intro = default
where notes_intro = 'Find course notes, previous question papers, and syllabus PDFs by university, branch, and semester.';

create or replace function public.cms_note_fields() returns trigger
language plpgsql set search_path = pg_catalog as $$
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
  new.updated_at := clock_timestamp();
  new.search_document := to_tsvector('simple', new.title || ' ' || new.description || ' ' ||
    regexp_replace(new.content, '<[^>]*>', ' ', 'g') || ' ' || array_to_string(new.tags, ' '));
  return new;
end;
$$;

create or replace function public.cms_save_note(p_note jsonb, p_curricula uuid[], p_expected timestamptz default null)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  incoming public.notes := jsonb_populate_record(null::public.notes, p_note);
  previous public.notes;
  actor_role text := public.cms_role();
  actor uuid := auth.uid();
  saved_id uuid;
  requested_at timestamptz;
  violated_constraint text;
begin
  if actor_role is null then raise exception 'CMS access requires MFA' using errcode = '42501'; end if;
  incoming.status := coalesce(incoming.status, 'draft');
  if actor_role = 'contributor' and (incoming.status <> 'draft' or coalesce(incoming.is_featured, false)) then
    raise exception 'Contributors can only save drafts' using errcode = '42501';
  end if;
  if cardinality(p_curricula) > 50 then raise exception 'Choose at most 50 additional placements' using errcode = '22023'; end if;

  incoming.external_url := public.normalize_drive_link(incoming.external_url);
  if incoming.external_url is null then raise exception 'Enter a valid Google Drive link' using errcode = '22023'; end if;
  if incoming.status = 'published' and coalesce(btrim(incoming.distribution_rights), '') = '' then
    raise exception 'Publishing requires distribution rights' using errcode = '23514';
  end if;

  if incoming.id is not null then
    select * into previous from public.notes n where n.id = incoming.id for update;
    if not found or (actor_role = 'contributor' and (previous.created_by is distinct from actor or previous.status <> 'draft')) then
      raise exception 'This note cannot be edited by this account' using errcode = '42501';
    end if;
    if previous.updated_at is distinct from p_expected then
      raise exception 'This note changed since it was opened. Reload before saving.' using errcode = '40001';
    end if;
    saved_id := previous.id;
    requested_at := previous.review_requested_at;
    delete from public.note_curricula where note_id = saved_id;
  else
    saved_id := gen_random_uuid();
  end if;

  insert into public.notes (
    id, title, slug, description, content, tags, subject_id, primary_curriculum_id, module_id, category_id,
    external_url, author, source, distribution_rights, academic_year, exam_session, seo_title,
    seo_description, og_image, canonical_url, allow_index, status, is_featured, created_by, published_at, review_requested_at
  ) values (
    saved_id, btrim(incoming.title), incoming.slug, coalesce(btrim(incoming.description), ''), coalesce(incoming.content, ''),
    coalesce(incoming.tags, '{}'), incoming.subject_id, incoming.primary_curriculum_id, incoming.module_id, incoming.category_id,
    incoming.external_url, coalesce(btrim(incoming.author), ''), coalesce(btrim(incoming.source), ''),
    coalesce(btrim(incoming.distribution_rights), ''), coalesce(btrim(incoming.academic_year), ''), coalesce(btrim(incoming.exam_session), ''),
    coalesce(btrim(incoming.seo_title), ''), coalesce(btrim(incoming.seo_description), ''), coalesce(btrim(incoming.og_image), ''),
    coalesce(btrim(incoming.canonical_url), ''), coalesce(incoming.allow_index, true), incoming.status,
    coalesce(incoming.is_featured, false), case when previous.id is null then actor else previous.created_by end,
    case when incoming.status = 'published' then coalesce(incoming.published_at, previous.published_at, now()) else incoming.published_at end,
    case when incoming.status = 'draft' then requested_at end
  ) on conflict (id) do update set
    title = excluded.title, slug = excluded.slug, description = excluded.description, content = excluded.content, tags = excluded.tags,
    subject_id = excluded.subject_id, primary_curriculum_id = excluded.primary_curriculum_id, module_id = excluded.module_id,
    category_id = excluded.category_id, external_url = excluded.external_url, author = excluded.author, source = excluded.source,
    distribution_rights = excluded.distribution_rights, academic_year = excluded.academic_year, exam_session = excluded.exam_session,
    seo_title = excluded.seo_title, seo_description = excluded.seo_description, og_image = excluded.og_image,
    canonical_url = excluded.canonical_url, allow_index = excluded.allow_index, status = excluded.status,
    is_featured = excluded.is_featured, published_at = excluded.published_at,
    review_requested_at = excluded.review_requested_at, updated_at = clock_timestamp();

  insert into public.note_curricula (note_id, curriculum_subject_id, subject_id)
  select saved_id, placement, incoming.subject_id
  from (select incoming.primary_curriculum_id as placement union select unnest(p_curricula)) placements;
  return saved_id;
exception when unique_violation then
  get stacked diagnostics violated_constraint = constraint_name;
  if violated_constraint = 'notes_drive_resource_id_idx' then
    raise exception 'This Google Drive resource is already in Notes. Edit the existing entry or assign it to another curriculum.' using errcode = '23505';
  end if;
  raise;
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
    if p_action = 'publish' and exists (
      select 1 from public.notes where id = any(p_ids) and (external_url is null or btrim(distribution_rights) = '')
    ) then
      raise exception 'Each published note needs a Google Drive link and distribution rights' using errcode = '23514';
    end if;
    update public.notes set
      status = case p_action when 'publish' then 'published' when 'archive' then 'archived' else 'draft' end,
      published_at = case when p_action = 'publish' then
        case when status = 'published' and published_at < now() then published_at else now() end
        else null end,
      review_requested_at = null
    where id = any(p_ids);
  end if;
  get diagnostics affected = row_count;
  if affected <> selected_count then raise exception 'One or more selected notes are unavailable' using errcode = '42501'; end if;
  -- Retain the RPC signature for clients that still expect an array.
  return '{}'::uuid[];
end;
$$;

create or replace view public.public_notes as
select n.id, n.title, n.slug::text, n.description, n.content, n.tags, n.subject_id, n.primary_curriculum_id, n.category_id,
  a.university_slug, a.university_name, a.scheme_slug, a.scheme_name, a.course_slug, a.course_name,
  a.branch_slug, a.branch_name, a.semester_number, a.subject_slug, a.subject_code, a.subject_name,
  c.name as category_name, c.kind as category_kind, m.number as module_number, m.name as module_name,
  n.author, n.academic_year, n.exam_session, n.seo_title, n.seo_description, n.og_image, n.canonical_url,
  n.allow_index, n.is_featured, false as allow_download, false as has_thumbnail,
  n.file_size, n.view_count, n.download_count, n.published_at, n.updated_at, n.external_url
from public.notes n
join public.study_catalog a on a.curriculum_id = n.primary_curriculum_id
join public.note_categories c on c.id = n.category_id
left join public.modules m on m.id = n.module_id
where n.status = 'published' and n.published_at <= now();

create or replace view public.cms_notes_with_context with (security_invoker = true) as
select n.id, n.title, n.slug::text, n.description, n.subject_id, n.primary_curriculum_id, n.category_id, n.module_id,
  n.file_size, n.view_count, n.download_count, n.status, n.created_at, n.updated_at, n.published_at,
  n.review_requested_at, n.created_by, n.file_path, n.file_id,
  a.university_name, a.scheme_name, a.branch_name, a.semester_number, a.subject_code,
  c.name as category_name, m.number as module_number, n.external_url
from public.notes n
join public.study_catalog a on a.curriculum_id = n.primary_curriculum_id
join public.note_categories c on c.id = n.category_id
left join public.modules m on m.id = n.module_id;

create function public.study_resource_page(p_filters jsonb, p_query text, p_kind text, p_module integer default null,
  p_offset integer default 0, p_limit integer default 12)
returns setof public.public_notes
language sql stable security definer set search_path = pg_catalog as $$
  with query as (
    select lower(btrim(regexp_replace(left(coalesce(p_query, ''), 120), '[[:space:]]+', ' ', 'g'))) as term
  )
  select p.* from public.public_notes p join public.notes n on n.id = p.id cross join query q
  where (nullif(p_kind, '') is null or p.category_kind = p_kind)
    and (p_module is null or p.module_number = p_module)
    and (coalesce(p_filters, '{}'::jsonb) = '{}'::jsonb or exists (
      select 1 from public.note_curricula nc join public.study_matches(p_filters) a on a.curriculum_id = nc.curriculum_subject_id
      where nc.note_id = n.id
    ))
    and (q.term = '' or n.search_document @@ plainto_tsquery('simple', q.term)
      or not exists (
        select 1 from unnest(string_to_array(q.term, ' ')) word
        where strpos(lower(concat_ws(' ', p.title, p.description, p.subject_name, p.subject_code,
          case when p.module_number is not null then 'Module ' || p.module_number end, p.module_name,
          p.category_name, p.university_name, p.branch_name, array_to_string(p.tags, ' '))), word) = 0
      ))
  order by p.is_featured desc, p.published_at desc, p.id
  offset greatest(0, coalesce(p_offset, 0)) limit least(51, greatest(1, coalesce(p_limit, 12)));
$$;
revoke all on function public.study_resource_page(jsonb, text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.study_resource_page(jsonb, text, text, integer, integer, integer) to anon, authenticated;

-- Keep stored legacy assets and their database records. The public API no
-- longer issues signed URLs and the legacy files remain available to staff.
revoke all on function public.public_note_asset(text, text) from public, anon, authenticated;
create or replace function public.cms_storage_read(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.media_files m
    where m.bucket = p_bucket and m.path = p_path and not m.removal_pending
      and (public.cms_can_edit() or (public.cms_role() = 'contributor' and m.uploaded_by = auth.uid()))
  );
$$;

-- Retain historical download counters while accepting only the current event types.
create or replace function public.record_study_event(p_event text, p_target uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  origin text := coalesce(headers->>'cf-connecting-ip', split_part(headers->>'x-forwarded-for', ',', 1), 'unknown');
  fingerprint text;
  added uuid;
  note uuid;
  permitted boolean;
begin
  if p_target is null then return false; end if;
  case p_event
    when 'note_view', 'resource_share' then
      select id into note from public.notes
      where id = p_target and status = 'published' and published_at <= now() for no key update;
      permitted := found;
    when 'subject_view' then
      select exists (select 1 from public.subjects where id = p_target) into permitted;
    when 'job_apply_click' then
      select exists (select 1 from public.jobs where id = p_target and status = 'published' and application_url is not null) into permitted;
    when 'certificate_click' then
      select exists (select 1 from public.certificates where id = p_target and coalesce(is_public, true) and verify_url is not null) into permitted;
    else return false;
  end case;
  if not permitted then return false; end if;

  select encode(sha256(convert_to(value || ':' || current_date || ':' || left(btrim(origin), 80), 'UTF8')), 'hex')
  into fingerprint from uyarcha_private.event_key;
  perform pg_advisory_xact_lock(hashtextextended(fingerprint, 0));
  if (select count(*) from public.note_events where source_hash = fingerprint and created_at >= now() - interval '1 minute') >= 60
    then return false; end if;
  insert into public.note_events (note_id, event, target_id, source_hash, window_start)
  values (note, p_event, p_target, fingerprint, date_bin('10 minutes', now(), timestamptz '2000-01-01'))
  on conflict (event, target_id, source_hash, window_start) do nothing returning id into added;
  if added is null then return false; end if;
  if p_event = 'note_view' then update public.notes set view_count = view_count + 1 where id = note; end if;
  return true;
end;
$$;

notify pgrst, 'reload schema';
commit;
