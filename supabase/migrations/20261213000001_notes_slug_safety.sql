begin;

do $$
begin
  if to_regprocedure('public.cms_validate_note_content(text,text,text,text)') is null then
    raise exception 'Apply the optional Notes metadata migration (20261213000000) before the slug migration.';
  end if;
end;
$$;

-- Keep generated slugs ASCII even when the database collation is non-English.
create or replace function public.cms_slug_from_title(p_title text, p_fallback text) returns text
language sql immutable strict set search_path = pg_catalog as $$
  select case when slug = '' then p_fallback
    when slug ~ '^(con|prn|aux|nul|com[1-9]|lpt[1-9])$' then slug || '-' || p_fallback
    else slug end
  from (select rtrim(left(btrim(regexp_replace(lower(regexp_replace(normalize(p_title, NFKD), U&'[\0300-\036f]', '', 'g') collate "C"),
    '[^a-z0-9]+', '-', 'g'), '-'), 120), '-') as slug) base;
$$;

create or replace function public.cms_save_note(p_note jsonb, p_curricula uuid[] default '{}', p_expected timestamptz default null)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  incoming public.notes;
  previous public.notes;
  actor_role text := public.cms_role();
  actor uuid := auth.uid();
  saved_id uuid;
  -- Match the whitespace accepted by the editor's String.trim().
  slug_whitespace constant text := U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff';
  requested_slug text;
  slug_base text;
  slug_suffix text;
  slug_attempt integer := 1;
  violated_constraint text;
begin
  if actor_role is null then raise exception 'CMS access requires MFA' using errcode = '42501'; end if;
  -- Resolve the optional slug as text before the notes row casts it to cms_slug.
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

  if jsonb_typeof(p_note->'slug') not in ('string', 'null') then
    raise exception 'Enter a URL slug as text or leave it blank' using errcode = '23514';
  end if;
  requested_slug := nullif(btrim(p_note->>'slug', slug_whitespace), '');
  slug_base := coalesce(requested_slug, previous.slug, public.cms_slug_from_title(incoming.title, 'note'));
  if length(slug_base) > 120 or slug_base collate "C" !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or slug_base ~ '^(con|prn|aux|nul|com[1-9]|lpt[1-9])$' then
    raise exception 'Use up to 120 lowercase letters and numbers separated by single hyphens, or leave the URL slug blank.'
      using errcode = '23514';
  end if;

  -- Keep URLs for notes with a publication record, including notes returned to draft.
  if previous.id is not null and slug_base is distinct from previous.slug and (
    previous.status = 'published' or exists (
      select 1 from public.admin_activity_logs activity
      where activity.entity = 'notes' and activity.entity_id = previous.id::text
        and (activity.action in ('publish', 'set published')
          or activity.metadata->>'status' = 'published' or activity.metadata->>'previous_status' = 'published')
    )
  ) then
    raise exception 'This note already has a published URL. Keep its current slug.' using errcode = '23514';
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
          -- The unique index arbitrates conflicts across concurrent saves.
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

notify pgrst, 'reload schema';
commit;
