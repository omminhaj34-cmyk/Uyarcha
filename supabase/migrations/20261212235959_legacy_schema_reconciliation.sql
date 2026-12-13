-- Restore the missing additive October changes on the deployed CMS baseline.
do $reconcile$
declare
  created_tables text[] := '{}';
  table_name text;
begin
  perform set_config('lock_timeout', '5s', true);
  if to_regprocedure('public.cms_role()') is null or to_regprocedure('public.normalize_drive_link(text)') is null then
    raise exception 'Install the CMS authorization and Drive Notes migrations before reconciling the legacy schema.';
  end if;

  alter table public.posts add column if not exists "readTime" text;
  if exists (select 1 from pg_attribute where attrelid = 'public.jobs'::regclass
      and attname = 'work_arrangement' and not atthasdef and not attisdropped) then
    alter table public.jobs alter column work_arrangement set default 'Remote';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.jobs'::regclass
      and attname = 'employment_type' and not atthasdef and not attisdropped) then
    alter table public.jobs alter column employment_type set default 'Full-time';
  end if;

  -- Production already has B-tree coverage for posts.slug and posts.views.
  create index if not exists idx_posts_status_pubdate on public.posts (status, publish_date desc) where deleted is not true;
  create index if not exists idx_posts_featured on public.posts (featured) where featured = true;
  create index if not exists idx_posts_category on public.posts (category);
  create index if not exists idx_posts_created_at on public.posts (created_at desc);
  create index if not exists idx_certificates_public on public.certificates (is_public, created_at desc);
  create index if not exists idx_jobs_status_published_at on public.jobs (status, published_at desc);
  create index if not exists idx_jobs_created_at on public.jobs (created_at desc);
  create index if not exists idx_jobs_role on public.jobs (role);

  -- Apply the CMS role gates only to newly created legacy taxonomy tables.
  if to_regclass('public.categories') is null then
    create table public.categories (
      id uuid primary key default gen_random_uuid(),
      name text unique not null,
      slug text unique not null,
      created_at timestamptz default now()
    );
    created_tables := array_append(created_tables, 'categories');
  end if;
  if to_regclass('public.tags') is null then
    create table public.tags (
      id uuid primary key default gen_random_uuid(),
      name text unique not null,
      created_at timestamptz default now()
    );
    created_tables := array_append(created_tables, 'tags');
  end if;
  if to_regclass('public.post_tags') is null then
    create table public.post_tags (
      post_id uuid references public.posts(id) on delete cascade,
      tag_id uuid references public.tags(id) on delete cascade,
      primary key (post_id, tag_id)
    );
    created_tables := array_append(created_tables, 'post_tags');
  end if;

  foreach table_name in array created_tables loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to anon, authenticated, service_role', table_name);
    execute format('grant insert, update, delete on public.%I to authenticated, service_role', table_name);
    execute format('create policy cms_super_admin_taxonomy_write on public.%I for all to authenticated
      using ((select public.is_admin())) with check ((select public.is_admin()))', table_name);
    if table_name = 'post_tags' then
      create policy cms_public_taxonomy on public.post_tags for select to anon, authenticated using (
        exists (select 1 from public.posts p where p.id = post_tags.post_id
          and p.status in ('published', 'scheduled') and p.deleted is not true
          and p.publish_date <= timezone('UTC', now()))
      );
    else
      execute format('create policy cms_public_taxonomy on public.%I for select to anon, authenticated using (true)', table_name);
    end if;
  end loop;

  -- Fill missing upload limits while keeping existing bucket visibility and files.
  insert into storage.buckets as bucket (id, name, public, file_size_limit, allowed_mime_types)
  select id, id, true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
  from (values ('Image'), ('images')) as legacy(id)
  on conflict (id) do update set
    file_size_limit = coalesce(bucket.file_size_limit, excluded.file_size_limit),
    allowed_mime_types = coalesce(bucket.allowed_mime_types, excluded.allowed_mime_types)
  where bucket.file_size_limit is null or bucket.allowed_mime_types is null;

  perform pg_notify('pgrst', 'reload schema');
end;
$reconcile$;
