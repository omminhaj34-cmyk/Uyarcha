-- Additive Notes/CMS schema for the existing Uyarcha project.
begin;

-- Profile authorization is installed by 20261211235959_cms_profile_authorization.sql.

create domain public.cms_slug as text check (
  length(value) <= 120 and value ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  and value !~ '^(con|prn|aux|nul|com[1-9]|lpt[1-9])$'
);

create table public.universities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 180),
  slug public.cms_slug not null unique check (slug <> 'resource'),
  abbreviation text not null check (length(btrim(abbreviation)) between 1 and 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.schemes (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 100),
  slug public.cms_slug not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (university_id, slug)
);
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  scheme_id uuid not null references public.schemes on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 100),
  slug public.cms_slug not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (scheme_id, slug)
);
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 140),
  slug public.cms_slug not null check (slug <> 'course'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, slug)
);
create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches on delete restrict,
  number smallint not null check (number between 1 and 16),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, number)
);
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 200),
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9 .&/-]{0,39}$'),
  slug public.cms_slug not null,
  description text not null default '' check (length(description) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (university_id, slug)
);
create index subjects_university_code_idx on public.subjects (university_id, code);
create table public.curriculum_subjects (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters on delete restrict,
  subject_id uuid not null references public.subjects on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (semester_id, subject_id),
  unique (id, subject_id)
);
create index curriculum_subjects_subject_idx on public.curriculum_subjects (subject_id);
create table public.modules (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects on delete restrict,
  number smallint not null check (number between 1 and 30),
  name text not null check (length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject_id, number),
  unique (id, subject_id)
);
create table public.note_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  slug public.cms_slug not null unique,
  kind text not null check (kind in ('notes', 'pyq', 'important', 'revision', 'syllabus', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.site_settings (
  id smallint primary key default 1 check (id = 1),
  notes_heading text not null default 'Study Resources' check (length(btrim(notes_heading)) between 1 and 90),
  notes_intro text not null default 'Find course notes, previous question papers, and syllabus PDFs by university, branch, and semester.'
    check (length(btrim(notes_intro)) between 1 and 300),
  notes_index_enabled boolean not null default true,
  ads_enabled boolean not null default true,
  pdf_upload_limit_mb smallint not null default 15 check (pdf_upload_limit_mb between 1 and 20),
  updated_at timestamptz not null default now()
);

create table public.media_files (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('notes-pdfs', 'notes-thumbnails', 'blog-images', 'certificate-images', 'company-logos')),
  path text not null check (length(path) <= 1024 and path ~ '^[a-z0-9][a-z0-9/.-]*$'),
  name text not null check (length(btrim(name)) between 1 and 255),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  size integer not null check (size between 1 and 20971520),
  uploaded_by uuid references auth.users on delete set null,
  removal_pending boolean not null default false,
  created_at timestamptz not null default now(),
  unique (bucket, path),
  check ((bucket = 'notes-pdfs') = (mime_type = 'application/pdf'))
);
create index media_files_owner_idx on public.media_files (uploaded_by, created_at desc);
create index media_files_date_idx on public.media_files (created_at desc, id);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 3 and 200),
  slug public.cms_slug not null unique,
  description text not null default '' check (length(description) <= 600),
  content text not null default '' check (octet_length(content) <= 120000),
  tags text[] not null default '{}' check (cardinality(tags) <= 25 and length(tags::text) <= 1200),
  subject_id uuid not null references public.subjects on delete restrict,
  primary_curriculum_id uuid not null,
  module_id uuid,
  category_id uuid not null references public.note_categories on delete restrict,
  file_id uuid references public.media_files on delete restrict,
  thumbnail_id uuid references public.media_files on delete restrict,
  file_path text,
  thumbnail_path text,
  file_size integer,
  author text not null default '' check (length(author) <= 150),
  source text not null default '' check (length(source) <= 500),
  distribution_rights text not null default '' check (length(distribution_rights) <= 500),
  academic_year text not null default '' check (length(academic_year) <= 40),
  exam_session text not null default '' check (length(exam_session) <= 100),
  seo_title text not null default '' check (length(seo_title) <= 100),
  seo_description text not null default '' check (length(seo_description) <= 320),
  og_image text not null default '' check (length(og_image) <= 1024 and (og_image = '' or og_image ~ '^https://[^[:space:]]+$')),
  canonical_url text not null default '' check (
    length(canonical_url) <= 1024 and (canonical_url = '' or canonical_url ~ '^https://uyarcha\.tech/[^?#[:space:]]*$')
  ),
  allow_index boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  is_featured boolean not null default false,
  allow_download boolean not null default true,
  view_count bigint not null default 0 check (view_count >= 0),
  download_count bigint not null default 0 check (download_count >= 0),
  created_by uuid references auth.users on delete set null,
  review_requested_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_document tsvector not null default ''::tsvector,
  foreign key (primary_curriculum_id, subject_id) references public.curriculum_subjects (id, subject_id) on delete restrict,
  foreign key (module_id, subject_id) references public.modules (id, subject_id) on delete restrict,
  unique (id, subject_id),
  check (status <> 'published' or (
    file_id is not null and file_path is not null and published_at is not null
    and length(btrim(distribution_rights)) > 0
  ))
);
create index notes_published_idx on public.notes (published_at desc, id) where status = 'published';
create index notes_subject_idx on public.notes (subject_id, published_at desc);
create index notes_category_idx on public.notes (category_id);
create index notes_module_idx on public.notes (module_id);
create index notes_owner_idx on public.notes (created_by, updated_at desc);
create index notes_updated_idx on public.notes (updated_at desc, id);
create index notes_file_idx on public.notes (file_id);
create index notes_thumbnail_idx on public.notes (thumbnail_id);
create index notes_search_idx on public.notes using gin (search_document);

create table public.note_curricula (
  note_id uuid not null,
  curriculum_subject_id uuid not null,
  subject_id uuid not null,
  foreign key (note_id, subject_id) references public.notes (id, subject_id) on delete cascade,
  foreign key (curriculum_subject_id, subject_id) references public.curriculum_subjects (id, subject_id) on delete restrict,
  primary key (note_id, curriculum_subject_id)
);
create index note_curricula_catalog_idx on public.note_curricula (curriculum_subject_id, note_id);

create table public.note_events (
  id uuid primary key default gen_random_uuid(),
  note_id uuid references public.notes on delete set null,
  event text not null check (event in ('note_view', 'note_download', 'resource_share', 'subject_view', 'job_apply_click', 'certificate_click')),
  target_id uuid not null,
  source_hash text not null,
  window_start timestamptz not null,
  created_at timestamptz not null default now(),
  unique (event, target_id, source_hash, window_start)
);
create index note_events_source_idx on public.note_events (source_hash, created_at desc);
create index note_events_reporting_idx on public.note_events (event, created_at desc, target_id);
create index note_events_note_idx on public.note_events (note_id);

create table public.admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users on delete set null,
  action text not null,
  entity text not null,
  entity_id text not null,
  label text,
  created_at timestamptz not null default now()
);
create index cms_activity_recent_idx on public.admin_activity_logs (created_at desc, id);
create index cms_activity_actor_idx on public.admin_activity_logs (actor_id, created_at desc);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 150),
  email text not null check (length(email) between 3 and 255),
  subject text not null check (length(subject) between 1 and 200),
  message text not null check (length(message) between 1 and 5000),
  status text not null default 'unread' check (status in ('unread', 'read', 'archived')),
  delivery text not null default 'pending' check (delivery in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cms_messages_inbox_idx on public.contact_messages (status, created_at desc);

create function public.cms_touch_updated_at() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
create function public.cms_preserve_parent() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if (to_jsonb(new)->tg_argv[0]) is distinct from (to_jsonb(old)->tg_argv[0]) then
    raise exception 'Create a new academic assignment to change its parent' using errcode = '23514';
  end if;
  return new;
end;
$$;
create function public.cms_check_curriculum() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if not exists (
    select 1 from public.semesters sem
    join public.branches b on b.id = sem.branch_id
    join public.courses c on c.id = b.course_id
    join public.schemes sch on sch.id = c.scheme_id
    join public.subjects sub on sub.university_id = sch.university_id
    where sem.id = new.semester_id and sub.id = new.subject_id
  ) then
    raise exception 'The subject and semester must belong to the same university' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger curriculum_university before insert or update on public.curriculum_subjects
  for each row execute function public.cms_check_curriculum();

do $$
declare t text;
declare relation text[];
begin
  foreach t in array array['universities','schemes','courses','branches','semesters','subjects','curriculum_subjects','modules','note_categories'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated, service_role', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy academic_public on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy academic_write on public.%I for all to authenticated using ((select public.cms_can_edit())) with check ((select public.cms_can_edit()))', t);
    execute format('create trigger cms_touch before update on public.%I for each row execute function public.cms_touch_updated_at()', t);
  end loop;
  foreach relation slice 1 in array array[
    array['schemes','university_id'], array['courses','scheme_id'], array['branches','course_id'],
    array['semesters','branch_id'], array['subjects','university_id'], array['modules','subject_id']
  ] loop
    execute format('create trigger cms_parent before update on public.%I for each row execute function public.cms_preserve_parent(%L)', relation[1], relation[2]);
  end loop;
  foreach t in array array['notes','note_curricula','media_files','note_events','admin_activity_logs','site_settings','contact_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end;
$$;
grant select on public.notes, public.note_curricula, public.media_files, public.admin_activity_logs, public.contact_messages to authenticated;
grant select on public.site_settings to anon, authenticated;
grant update (notes_heading, notes_intro, notes_index_enabled, ads_enabled, pdf_upload_limit_mb) on public.site_settings to authenticated;
grant update (status) on public.contact_messages to authenticated;

create policy notes_staff on public.notes for select to authenticated using (
  (select public.cms_can_edit()) or (created_by = (select auth.uid()) and (select public.cms_role()) = 'contributor')
);
create policy note_curricula_staff on public.note_curricula for select to authenticated using (
  exists (select 1 from public.notes n where n.id = note_id)
);
create policy media_staff on public.media_files for select to authenticated using (
  (select public.cms_can_edit()) or (uploaded_by = (select auth.uid()) and (select public.cms_role()) = 'contributor')
);
create policy activity_staff on public.admin_activity_logs for select to authenticated using (
  (select public.cms_can_edit()) or (actor_id = (select auth.uid()) and (select public.cms_role()) = 'contributor')
);
create policy settings_public on public.site_settings for select to anon, authenticated using (true);
create policy settings_admin on public.site_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy messages_admin on public.contact_messages for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create trigger cms_touch before update on public.site_settings for each row execute function public.cms_touch_updated_at();
create trigger cms_touch before update on public.contact_messages for each row execute function public.cms_touch_updated_at();

-- Existing published-content policies and administrator deletion policies stay in place.
grant select on public.posts, public.jobs, public.certificates to anon, authenticated;
grant insert, update, delete on public.posts, public.jobs, public.certificates to authenticated;
do $$
declare t text;
begin
  foreach t in array array['posts','jobs','certificates'] loop
    execute format('create policy cms_editor_read on public.%I for select to authenticated using ((select public.cms_can_edit()))', t);
    execute format('create policy cms_editor_insert on public.%I for insert to authenticated with check ((select public.cms_can_edit()))', t);
    execute format('create policy cms_editor_update on public.%I for update to authenticated using ((select public.cms_can_edit())) with check ((select public.cms_can_edit()))', t);
  end loop;
end;
$$;
create policy cms_editor_legacy_image_upload on storage.objects for insert to authenticated
  with check (bucket_id in ('Image', 'images') and (select public.cms_can_edit()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('notes-pdfs', 'notes-pdfs', false, 20971520, array['application/pdf']),
  ('notes-thumbnails', 'notes-thumbnails', false, 5242880, array['image/jpeg','image/png','image/webp','image/gif']),
  ('blog-images', 'blog-images', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif']),
  ('certificate-images', 'certificate-images', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif']),
  ('company-logos', 'company-logos', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into public.site_settings (id) values (1);
insert into public.note_categories (name, slug, kind) values
  ('Module Notes', 'module-notes', 'notes'),
  ('Previous Question Papers', 'previous-question-papers', 'pyq'),
  ('Important Questions', 'important-questions', 'important'),
  ('Revision Notes', 'revision-notes', 'revision'),
  ('Syllabus', 'syllabus', 'syllabus');

with university as (
  insert into public.universities (name, slug, abbreviation)
  values ('APJ Abdul Kalam Technological University', 'ktu', 'KTU') returning id
), schemes as (
  insert into public.schemes (university_id, name, slug)
  select id, year, year from university cross join (values ('2019'), ('2024')) y(year)
  returning id
), courses as (
  insert into public.courses (scheme_id, name, slug)
  select id, 'B.Tech', 'btech' from schemes returning id
), branches as (
  insert into public.branches (course_id, name, slug)
  select id, name, slug from courses cross join (values
    ('AI & DS', 'ai-ds'), ('CSE', 'cse'), ('IT', 'it'), ('ECE', 'ece'),
    ('EEE', 'eee'), ('Mechanical', 'mechanical'), ('Civil', 'civil')
  ) b(name, slug) returning id
)
insert into public.semesters (branch_id, number)
select id, number from branches cross join generate_series(1, 8) s(number);

commit;
