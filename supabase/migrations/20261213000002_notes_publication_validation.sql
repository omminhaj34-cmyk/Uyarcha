begin;

do $$
begin
  if to_regprocedure('public.cms_add_note_subject(uuid,uuid,uuid,text,text)') is null
    or coalesce(strpos(pg_get_functiondef(to_regprocedure('public.cms_save_note(jsonb,uuid[],timestamptz)')), 'requested_slug'), 0) = 0 then
    raise exception 'Apply the optional Notes metadata and slug migrations (20261213000000 and 20261213000001) before this migration.';
  end if;
end;
$$;

-- Retain the publication timestamp and legacy attachment rules.
-- The save and publish RPCs require a valid Drive link for new publication.
alter table public.notes
  alter column distribution_rights drop not null,
  alter column distribution_rights drop default,
  drop constraint if exists notes_publication_check,
  add constraint notes_publication_check check (
    status <> 'published' or (published_at is not null
      and (external_url is not null or (file_id is not null and file_path is not null)))
  );

create or replace function public.cms_validate_note_content(p_title text, p_description text, p_content text, p_link text) returns void
language plpgsql immutable set search_path = pg_catalog as $$
begin
  if coalesce(length(btrim(p_title)), 0) not between 3 and 200 or p_title !~ U&'[^[:space:]\00a0\1680\2000-\200d\202f\205f\3000\feff]' then
    raise exception 'Enter a note title with 3 to 200 characters' using errcode = '23514';
  end if;
  if coalesce(length(btrim(p_description)), 0) not between 1 and 600 or p_description !~ U&'[^[:space:]\00a0\1680\2000-\200d\202f\205f\3000\feff]' then
    raise exception 'Enter a short description of up to 600 characters' using errcode = '23514';
  end if;
  if octet_length(p_content) > 120000 or public.cms_note_text(p_content) = '' then
    raise exception 'Enter rich text content of up to 120 KB' using errcode = '23514';
  end if;
  if public.normalize_drive_link(p_link) is null then raise exception 'Enter a valid Google Drive link' using errcode = '22023'; end if;
end;
$$;

create or replace function public.cms_save_note(p_note jsonb, p_curricula uuid[] default '{}', p_expected timestamptz default null)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  incoming public.notes;
  previous public.notes;
  editor_payload jsonb;
  actor_role text := public.cms_role();
  actor uuid := auth.uid();
  saved_id uuid;
  -- Match the whitespace accepted by the editor's String.trim().
  input_whitespace constant text := U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff';
  requested_slug text;
  slug_base text;
  slug_suffix text;
  slug_attempt integer := 1;
  violated_constraint text;
begin
  if actor_role is null then raise exception 'CMS access requires MFA' using errcode = '42501'; end if;
  if jsonb_typeof(p_note) is distinct from 'object' then
    raise exception 'Send the note fields as an object' using errcode = '22023';
  end if;

  -- Cast only editable values. Blank controls, including IDs and schedule, act as omissions.
  -- The optional slug is validated as text before it is assigned to the cms_slug domain.
  select coalesce(jsonb_object_agg(field.key, field.value), '{}'::jsonb) into editor_payload
  from jsonb_each(p_note) field
  where field.key in (
    'id', 'title', 'description', 'content', 'external_url', 'tags', 'status', 'published_at',
    'subject_id', 'primary_curriculum_id', 'module_id', 'category_id', 'university_id', 'scheme_id',
    'course_id', 'branch_id', 'semester_id', 'author', 'source', 'distribution_rights', 'academic_year',
    'exam_session', 'seo_title', 'seo_description', 'og_image', 'canonical_url', 'allow_index', 'is_featured'
  ) and (field.key = 'id' or jsonb_typeof(field.value) <> 'string'
    or btrim(field.value #>> '{}', input_whitespace) <> '');
  incoming := jsonb_populate_record(null::public.notes, editor_payload);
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

  incoming.title := btrim(incoming.title, input_whitespace);
  incoming.description := btrim(incoming.description, input_whitespace);
  incoming.external_url := public.normalize_drive_link(incoming.external_url);
  perform public.cms_validate_note_content(incoming.title, incoming.description, incoming.content, incoming.external_url);

  if jsonb_typeof(p_note->'slug') not in ('string', 'null') then
    raise exception 'Enter a URL slug as text or leave it blank' using errcode = '23514';
  end if;
  requested_slug := nullif(btrim(p_note->>'slug', input_whitespace), '');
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
        incoming.external_url, nullif(btrim(incoming.author, input_whitespace), ''), nullif(btrim(incoming.source, input_whitespace), ''),
        nullif(btrim(incoming.distribution_rights, input_whitespace), ''), nullif(btrim(incoming.academic_year, input_whitespace), ''), nullif(btrim(incoming.exam_session, input_whitespace), ''),
        nullif(btrim(incoming.seo_title, input_whitespace), ''), nullif(btrim(incoming.seo_description, input_whitespace), ''), nullif(btrim(incoming.og_image, input_whitespace), ''),
        nullif(btrim(incoming.canonical_url, input_whitespace), ''), coalesce(incoming.allow_index, true), incoming.status,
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
  elsif p_action = 'publish' then
    perform public.cms_validate_note_content(title, description, content, external_url)
    from public.notes where id = any(p_ids);

    update public.notes set
      status = 'published',
      published_at = coalesce(case when status = 'published' or published_at > now() then published_at end, now()),
      review_requested_at = null
    where id = any(p_ids);
  else
    update public.notes set status = case when p_action = 'archive' then 'archived' else 'draft' end,
      published_at = null, review_requested_at = null
    where id = any(p_ids);
  end if;
  get diagnostics affected = row_count;
  if affected <> selected_count then raise exception 'One or more selected notes are unavailable' using errcode = '42501'; end if;
  return '{}'::uuid[];
end;
$$;

notify pgrst, 'reload schema';
commit;
