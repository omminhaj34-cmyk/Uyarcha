begin;

create function public.cms_note_fields() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
declare asset public.media_files;
begin
  if tg_op = 'UPDATE' and
    (to_jsonb(new) - array['view_count','download_count','created_by']) =
    (to_jsonb(old) - array['view_count','download_count','created_by']) then
    return new;
  end if;
  new.file_path := null;
  new.file_size := null;
  new.thumbnail_path := null;

  if new.file_id is not null then
    select * into asset from public.media_files m
    where m.id = new.file_id and m.bucket = 'notes-pdfs' and not m.removal_pending for share;
    if not found then raise exception 'Choose an available PDF' using errcode = '23514'; end if;
    if public.cms_role() = 'contributor' and asset.uploaded_by is distinct from auth.uid() then
      raise exception 'You can only attach your own uploads' using errcode = '42501';
    end if;
    new.file_path := asset.path;
    new.file_size := asset.size;
  end if;
  if new.thumbnail_id is not null then
    select * into asset from public.media_files m
    where m.id = new.thumbnail_id and m.bucket = 'notes-thumbnails' and not m.removal_pending for share;
    if not found then raise exception 'Choose an available thumbnail' using errcode = '23514'; end if;
    if public.cms_role() = 'contributor' and asset.uploaded_by is distinct from auth.uid() then
      raise exception 'You can only attach your own uploads' using errcode = '42501';
    end if;
    new.thumbnail_path := asset.path;
  end if;
  new.updated_at := clock_timestamp();
  new.search_document := to_tsvector('simple',
    new.title || ' ' || new.description || ' ' ||
    regexp_replace(new.content, '<[^>]*>', ' ', 'g') || ' ' || array_to_string(new.tags, ' '));
  return new;
end;
$$;
create trigger cms_note_fields before insert or update on public.notes for each row execute function public.cms_note_fields();

create view public.study_catalog with (security_invoker = true) as
select u.id as university_id, u.slug::text as university_slug, u.name as university_name, u.abbreviation,
  s.id as scheme_id, s.slug::text as scheme_slug, s.name as scheme_name,
  c.id as course_id, c.slug::text as course_slug, c.name as course_name,
  b.id as branch_id, b.slug::text as branch_slug, b.name as branch_name,
  se.id as semester_id, se.number as semester_number,
  cs.id as curriculum_id, sub.id as subject_id, sub.slug::text as subject_slug,
  sub.name as subject_name, sub.code as subject_code, sub.description as subject_description,
  (select count(*)::integer from public.modules m where m.subject_id = sub.id) as module_count
from public.universities u
left join public.schemes s on s.university_id = u.id
left join public.courses c on c.scheme_id = s.id
left join public.branches b on b.course_id = c.id
left join public.semesters se on se.branch_id = b.id
left join public.curriculum_subjects cs on cs.semester_id = se.id
left join public.subjects sub on sub.id = cs.subject_id;
revoke all on public.study_catalog from public, anon, authenticated;
grant select on public.study_catalog to anon, authenticated, service_role;

create view public.public_notes as
select n.id, n.title, n.slug::text, n.description, n.content, n.tags, n.subject_id, n.primary_curriculum_id, n.category_id,
  a.university_slug, a.university_name, a.scheme_slug, a.scheme_name, a.course_slug, a.course_name,
  a.branch_slug, a.branch_name, a.semester_number, a.subject_slug, a.subject_code, a.subject_name,
  c.name as category_name, c.kind as category_kind, m.number as module_number, m.name as module_name,
  n.author, n.academic_year, n.exam_session, n.seo_title, n.seo_description, n.og_image, n.canonical_url,
  n.allow_index, n.is_featured, n.allow_download, (n.thumbnail_id is not null) as has_thumbnail,
  n.file_size, n.view_count, n.download_count, n.published_at, n.updated_at
from public.notes n
join public.study_catalog a on a.curriculum_id = n.primary_curriculum_id
join public.note_categories c on c.id = n.category_id
left join public.modules m on m.id = n.module_id
where n.status = 'published' and n.published_at <= now();
revoke all on public.public_notes from public, anon, authenticated;
grant select on public.public_notes to anon, authenticated, service_role;

create view public.cms_notes_with_context with (security_invoker = true) as
select n.id, n.title, n.slug::text, n.description, n.subject_id, n.primary_curriculum_id, n.category_id, n.module_id,
  n.file_size, n.view_count, n.download_count, n.status, n.created_at, n.updated_at, n.published_at,
  n.review_requested_at, n.created_by, n.file_path, n.file_id,
  a.university_name, a.scheme_name, a.branch_name, a.semester_number, a.subject_code,
  c.name as category_name, m.number as module_number
from public.notes n
join public.study_catalog a on a.curriculum_id = n.primary_curriculum_id
join public.note_categories c on c.id = n.category_id
left join public.modules m on m.id = n.module_id;
revoke all on public.cms_notes_with_context from public, anon, authenticated;
grant select on public.cms_notes_with_context to authenticated;

create function public.study_matches(p_filters jsonb)
returns setof public.study_catalog
language sql stable set search_path = pg_catalog, public as $$
  select a.* from public.study_catalog a
  where (p_filters->>'university' is null or a.university_slug = p_filters->>'university')
    and (p_filters->>'scheme' is null or a.scheme_slug = p_filters->>'scheme')
    and (p_filters->>'course' is null or a.course_slug = p_filters->>'course')
    and (p_filters->>'branch' is null or a.branch_slug = p_filters->>'branch')
    and (p_filters->>'semester' is null or a.semester_number::text = p_filters->>'semester')
    and (p_filters->>'subject' is null or a.subject_slug = p_filters->>'subject');
$$;
revoke all on function public.study_matches(jsonb) from public;
grant execute on function public.study_matches(jsonb) to anon, authenticated;

create function public.study_options(p_level text, p_filters jsonb)
returns table (value text, label text)
language sql stable set search_path = pg_catalog, public as $$
  select pick.value, pick.label
  from public.study_matches(p_filters) a
  cross join lateral (values
    ('university', a.university_slug, a.university_name, null),
    ('scheme', a.scheme_slug, a.scheme_name, null),
    ('course', a.course_slug, a.course_name, null),
    ('branch', a.branch_slug, a.branch_name, null),
    ('semester', a.semester_number::text, 'S' || a.semester_number, a.semester_number),
    ('subject', a.subject_slug, a.subject_name || ' (' || a.subject_code || ')', null)
  ) as pick(level, value, label, position)
  where pick.level = p_level and pick.value is not null
  group by pick.value, pick.label, pick.position
  order by pick.position nulls last, pick.label, pick.value;
$$;
revoke all on function public.study_options(text, jsonb) from public;
grant execute on function public.study_options(text, jsonb) to anon, authenticated;

create function public.study_subjects(p_filters jsonb, p_query text, p_kind text, p_offset integer, p_limit integer)
returns table (
  curriculum_id uuid, university_slug text, university_name text, scheme_slug text, scheme_name text,
  course_slug text, course_name text, branch_slug text, branch_name text, semester_number smallint,
  subject_id uuid, subject_slug text, subject_name text, subject_code text, subject_description text,
  module_count integer, resource_count bigint
)
language sql stable security definer set search_path = pg_catalog, public as $$
  with terms as (
    select lower(btrim(left(coalesce(p_query, ''), 120))) as value
  ), resources as (
    select link.curriculum_subject_id, link.note_id
    from public.notes n join public.note_categories c on c.id = n.category_id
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
revoke all on function public.study_subjects(jsonb, text, text, integer, integer) from public;
grant execute on function public.study_subjects(jsonb, text, text, integer, integer) to anon, authenticated;

create function public.study_resources(p_curriculum uuid, p_query text, p_kind text)
returns setof public.public_notes
language sql stable security definer set search_path = pg_catalog, public as $$
  with q as (select lower(btrim(left(coalesce(p_query, ''), 120))) as term)
  select p.*
  from public.public_notes p
  join public.notes n on n.id = p.id
  join public.note_curricula nc on nc.note_id = p.id
  join public.subjects s on s.id = p.subject_id
  cross join q
  where nc.curriculum_subject_id = p_curriculum and (nullif(p_kind, '') is null or p.category_kind = p_kind)
    and (q.term = '' or n.search_document @@ plainto_tsquery('simple', q.term)
      or strpos(lower(n.title), q.term) > 0 or strpos(lower(n.description), q.term) > 0
      or strpos(lower(s.code), q.term) > 0 or strpos(lower(s.name), q.term) > 0);
$$;
revoke all on function public.study_resources(uuid, text, text) from public;
grant execute on function public.study_resources(uuid, text, text) to anon, authenticated;

create function public.public_note_asset(p_slug text, p_kind text)
returns table (bucket text, path text, allow_download boolean)
language sql stable security definer set search_path = pg_catalog, public as $$
  select m.bucket, m.path, n.allow_download
  from public.notes n join public.media_files m on m.id = case p_kind when 'pdf' then n.file_id when 'thumbnail' then n.thumbnail_id end
  where n.slug = p_slug and n.status = 'published' and n.published_at <= now() and not m.removal_pending;
$$;
revoke all on function public.public_note_asset(text, text) from public;
grant execute on function public.public_note_asset(text, text) to anon, authenticated;

create function public.cms_storage_read(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.media_files m
    where m.bucket = p_bucket and m.path = p_path and not m.removal_pending and (
      public.cms_can_edit() or (public.cms_role() = 'contributor' and m.uploaded_by = auth.uid()) or
      exists (
        select 1 from public.notes n
        where n.status = 'published' and n.published_at <= now()
          and (n.file_id = m.id or n.thumbnail_id = m.id)
      )
    )
  );
$$;
revoke all on function public.cms_storage_read(text, text) from public;
grant execute on function public.cms_storage_read(text, text) to anon, authenticated;

create policy cms_managed_media_select on storage.objects for select to anon, authenticated
using (bucket_id in ('notes-pdfs','notes-thumbnails','blog-images','certificate-images','company-logos')
  and public.cms_storage_read(bucket_id, name));
create policy cms_managed_media_guard on storage.objects as restrictive for select to anon, authenticated
using (bucket_id not in ('notes-pdfs','notes-thumbnails','blog-images','certificate-images','company-logos')
  or public.cms_storage_read(bucket_id, name));
create policy cms_media_server_insert on storage.objects as restrictive for insert to anon, authenticated
with check (bucket_id not in ('notes-pdfs','notes-thumbnails','blog-images','certificate-images','company-logos'));
create policy cms_media_server_update on storage.objects as restrictive for update to anon, authenticated
using (bucket_id not in ('notes-pdfs','notes-thumbnails','blog-images','certificate-images','company-logos'))
with check (bucket_id not in ('notes-pdfs','notes-thumbnails','blog-images','certificate-images','company-logos'));
create policy cms_media_server_delete on storage.objects as restrictive for delete to anon, authenticated
using (bucket_id not in ('notes-pdfs','notes-thumbnails','blog-images','certificate-images','company-logos'));

create function public.cms_save_note(p_note jsonb, p_curricula uuid[], p_expected timestamptz default null)
returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  incoming public.notes := jsonb_populate_record(null::public.notes, p_note);
  previous public.notes;
  actor_role text := public.cms_role();
  actor uuid := auth.uid();
  saved_id uuid;
  requested_at timestamptz;
begin
  if actor_role is null then raise exception 'CMS access requires MFA' using errcode = '42501'; end if;
  if incoming.status is null then incoming.status := 'draft'; end if;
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
    saved_id := previous.id;
    requested_at := previous.review_requested_at;
    delete from public.note_curricula where note_id = saved_id;
  else
    saved_id := gen_random_uuid();
  end if;

  insert into public.notes as n (
    id, title, slug, description, content, tags, subject_id, primary_curriculum_id, module_id, category_id,
    file_id, thumbnail_id, author, source, distribution_rights, academic_year, exam_session, seo_title,
    seo_description, og_image, canonical_url, allow_index, status, is_featured, allow_download, created_by,
    published_at, review_requested_at
  ) values (
    saved_id, btrim(incoming.title), incoming.slug, coalesce(btrim(incoming.description), ''), coalesce(incoming.content, ''),
    coalesce(incoming.tags, '{}'), incoming.subject_id, incoming.primary_curriculum_id, incoming.module_id, incoming.category_id,
    incoming.file_id, incoming.thumbnail_id, coalesce(btrim(incoming.author), ''), coalesce(btrim(incoming.source), ''),
    coalesce(btrim(incoming.distribution_rights), ''), coalesce(btrim(incoming.academic_year), ''), coalesce(btrim(incoming.exam_session), ''),
    coalesce(btrim(incoming.seo_title), ''), coalesce(btrim(incoming.seo_description), ''), coalesce(btrim(incoming.og_image), ''),
    coalesce(btrim(incoming.canonical_url), ''), coalesce(incoming.allow_index, true), incoming.status,
    coalesce(incoming.is_featured, false), coalesce(incoming.allow_download, true),
    case when previous.id is null then actor else previous.created_by end,
    case when incoming.status = 'published' then coalesce(incoming.published_at, now()) else incoming.published_at end,
    case when incoming.status = 'draft' then requested_at end
  )
  on conflict (id) do update set
    title = excluded.title, slug = excluded.slug, description = excluded.description, content = excluded.content, tags = excluded.tags,
    subject_id = excluded.subject_id, primary_curriculum_id = excluded.primary_curriculum_id, module_id = excluded.module_id,
    category_id = excluded.category_id, file_id = excluded.file_id, thumbnail_id = excluded.thumbnail_id,
    author = excluded.author, source = excluded.source, distribution_rights = excluded.distribution_rights,
    academic_year = excluded.academic_year, exam_session = excluded.exam_session, seo_title = excluded.seo_title,
    seo_description = excluded.seo_description, og_image = excluded.og_image, canonical_url = excluded.canonical_url,
    allow_index = excluded.allow_index, status = excluded.status, is_featured = excluded.is_featured,
    allow_download = excluded.allow_download, published_at = excluded.published_at,
    review_requested_at = excluded.review_requested_at, updated_at = clock_timestamp();

  insert into public.note_curricula (note_id, curriculum_subject_id, subject_id)
  select saved_id, placement, incoming.subject_id
  from (select incoming.primary_curriculum_id as placement union select unnest(p_curricula)) placements;
  return saved_id;
end;
$$;
revoke all on function public.cms_save_note(jsonb, uuid[], timestamptz) from public;
grant execute on function public.cms_save_note(jsonb, uuid[], timestamptz) to authenticated;

create function public.cms_note_action(p_ids uuid[], p_action text)
returns uuid[] language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  actor_role text := public.cms_role();
  affected integer;
  selected_count integer := (select count(distinct x) from unnest(p_ids) x);
  media_ids uuid[];
begin
  if actor_role is null or p_action is null
    or p_action not in ('publish', 'unpublish', 'archive', 'delete', 'review')
    or (actor_role = 'contributor' and p_action <> 'review')
    or (p_action = 'delete' and actor_role <> 'super_admin') then
    raise exception 'You do not have permission for this action' using errcode = '42501';
  end if;
  if selected_count not between 1 and 100 then raise exception 'Select between 1 and 100 notes' using errcode = '22023'; end if;

  if p_action = 'delete' then
    perform id from public.notes where id = any(p_ids) order by id for update;
    select array_agg(distinct f.id) into media_ids from public.notes n
      cross join lateral unnest(array[n.file_id, n.thumbnail_id]) f(id)
      where n.id = any(p_ids) and f.id is not null;
    delete from public.notes where id = any(p_ids);
  elsif p_action = 'review' then
    update public.notes set review_requested_at = now()
    where id = any(p_ids) and status = 'draft'
      and (actor_role <> 'contributor' or created_by = auth.uid());
  else
    if p_action = 'publish' and exists (
      select 1 from public.notes where id = any(p_ids) and (file_id is null or btrim(distribution_rights) = '')
    ) then
      raise exception 'Each published note needs a validated PDF and distribution rights' using errcode = '23514';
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
  return coalesce(media_ids, '{}');
end;
$$;
revoke all on function public.cms_note_action(uuid[], text) from public;
grant execute on function public.cms_note_action(uuid[], text) to authenticated;

create function public.cms_claim_media(p_id uuid, p_actor uuid)
returns public.media_files language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  asset public.media_files;
  actor_role text;
  reference_path text;
begin
  select coalesce(p.cms_role, case when p.role = 'admin' then 'super_admin' end)
  into actor_role from public.profiles p where p.id = p_actor;
  select * into asset from public.media_files where id = p_id for update;
  if not found then return null; end if;
  if actor_role is null or (actor_role = 'contributor' and asset.uploaded_by is distinct from p_actor) then
    raise exception 'You do not have permission to remove this upload' using errcode = '42501';
  end if;
  reference_path := '/' || asset.bucket || '/' || asset.path;
  if exists (
    select 1 from public.notes where file_id = p_id or thumbnail_id = p_id or strpos(og_image, reference_path) > 0 or strpos(content, reference_path) > 0
    union all select 1 from public.posts where strpos(coalesce(image, ''), reference_path) > 0 or strpos(coalesce(content, ''), reference_path) > 0
    union all select 1 from public.jobs where strpos(coalesce(image_url, ''), reference_path) > 0
    union all select 1 from public.certificates where strpos(coalesce(image, ''), reference_path) > 0
  ) then raise exception 'This upload is referenced by content. Remove the reference first.' using errcode = '23503'; end if;
  update public.media_files set removal_pending = true where id = p_id returning * into asset;
  return asset;
end;
$$;
revoke all on function public.cms_claim_media(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cms_claim_media(uuid, uuid) to service_role;

create function public.cms_guard_media_references() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  row_data jsonb := to_jsonb(new);
  text_fields text := concat_ws(' ', row_data->>'image', row_data->>'image_url', row_data->>'og_image', row_data->>'content');
  pending boolean;
begin
  for pending in
    select m.removal_pending from public.media_files m
    join (
      select distinct matched[1] as bucket, matched[2] as path
      from regexp_matches(text_fields, '/(blog-images|certificate-images|company-logos)/([a-z0-9/.-]+)', 'g') matched
    ) refs on refs.bucket = m.bucket and refs.path = m.path
    order by m.id for share of m
  loop
    if pending then
      raise exception 'A referenced media file is being removed' using errcode = '23503';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.cms_guard_media_references() from public, anon, authenticated;
create trigger cms_media_reference before insert or update of og_image, content on public.notes
  for each row execute function public.cms_guard_media_references();
create trigger cms_media_reference before insert or update of image, content on public.posts
  for each row execute function public.cms_guard_media_references();
create trigger cms_media_reference before insert or update of image_url on public.jobs
  for each row execute function public.cms_guard_media_references();
create trigger cms_media_reference before insert or update of image on public.certificates
  for each row execute function public.cms_guard_media_references();

create function public.cms_users(p_search text, p_offset integer)
returns table (id uuid, email text, cms_role text, created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if not public.is_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  return query
  select u.id, u.email::text, coalesce(p.cms_role, case when p.role = 'admin' then 'super_admin' end), u.created_at
  from auth.users u left join public.profiles p on p.id = u.id
  where strpos(lower(coalesce(u.email, '')), lower(left(coalesce(p_search, ''), 180))) > 0
  order by u.created_at desc, u.id offset greatest(p_offset, 0) limit 26;
end;
$$;
revoke all on function public.cms_users(text, integer) from public, anon;
grant execute on function public.cms_users(text, integer) to authenticated;

create function public.cms_set_role(p_id uuid, p_role text)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  perform pg_advisory_xact_lock(69144001);
  if not public.is_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  if p_id = auth.uid() then raise exception 'Another Super Admin must change your access' using errcode = '42501'; end if;
  if p_role is not null and p_role not in ('super_admin', 'editor', 'contributor') then
    raise exception 'Unknown CMS role' using errcode = '22023';
  end if;
  insert into public.profiles (id, role, cms_role)
  values (p_id, case when p_role = 'super_admin' then 'admin' else 'editor' end, p_role)
  on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;
end;
$$;
revoke all on function public.cms_set_role(uuid, text) from public, anon;
grant execute on function public.cms_set_role(uuid, text) to authenticated;

create function public.cms_audit() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  row_data jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  previous jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  verb text := lower(tg_op);
begin
  if tg_table_name = 'notes' and tg_op = 'UPDATE' and row_data->>'updated_at' = previous->>'updated_at' then return null; end if;
  if tg_table_name = 'posts' and tg_op = 'UPDATE' and row_data - 'views' = previous - 'views' then return null; end if;
  if tg_table_name = 'contact_messages' and tg_op <> 'DELETE' and previous->>'status' is not distinct from row_data->>'status' then return null; end if;
  if tg_table_name = 'contact_messages' and tg_op = 'UPDATE' and auth.uid() is null then return null; end if;
  if tg_table_name = 'notes' and row_data->>'status' is distinct from previous->>'status' and tg_op = 'UPDATE' then
    verb := 'set ' || (row_data->>'status');
  elsif tg_table_name = 'notes' and tg_op = 'UPDATE'
    and row_data->>'review_requested_at' is not null and row_data->>'review_requested_at' is distinct from previous->>'review_requested_at' then
    verb := 'requested review';
  end if;
  insert into public.admin_activity_logs (actor_id, action, entity, entity_id, label)
  values (coalesce(auth.uid(), case when tg_table_name = 'media_files' and tg_op = 'INSERT' then (row_data->>'uploaded_by')::uuid end),
    verb, tg_table_name, row_data->>'id',
    case when tg_table_name <> 'contact_messages' then left(coalesce(row_data->>'title', row_data->>'name'), 200) end);
  return null;
end;
$$;
revoke all on function public.cms_audit() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['notes','universities','schemes','courses','branches','semesters','subjects','curriculum_subjects','modules',
    'note_categories','media_files','profiles','site_settings','contact_messages','posts','jobs','certificates'] loop
    execute format('create trigger cms_audit after insert or update or delete on public.%I for each row execute function public.cms_audit()', t);
  end loop;
end;
$$;

-- An Editor can unpublish an article. Permanent and soft deletion are Super Admin actions.
create function public.cms_guard_article_deletion() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if auth.uid() is not null and not public.is_admin() and (
    (tg_op = 'UPDATE' and new.deleted is true and old.deleted is distinct from new.deleted)
    or (tg_op = 'INSERT' and new.deleted is true)
  ) then raise exception 'Super Admin access required to delete articles' using errcode = '42501'; end if;
  return new;
end;
$$;
create trigger cms_article_guard before insert or update of deleted on public.posts
  for each row execute function public.cms_guard_article_deletion();

commit;
