-- Step 1: Technical & AdSense readiness schema additions
-- Reversible via supabase/ops/rollback_adsense_technical_settings.sql

-- 1. Configurable site_settings fields (footer tagline, jobs label, certificates badge & visibility, default author)
alter table public.site_settings
  add column if not exists footer_tagline text not null
    default 'Technology, AI and Software Engineering — practical articles, curated jobs, and study resources on Uyarcha.'
    check (length(btrim(footer_tagline)) between 10 and 320),
  add column if not exists jobs_label text not null
    default 'curated'
    check (length(btrim(jobs_label)) between 1 and 40),
  add column if not exists certificates_badge_label text not null
    default 'Featured Credentials'
    check (length(btrim(certificates_badge_label)) between 1 and 60),
  add column if not exists certificates_visible boolean not null default true,
  add column if not exists default_author text not null
    default 'Uyarcha Team'
    check (length(btrim(default_author)) between 2 and 120);

grant update (
  footer_tagline,
  jobs_label,
  certificates_badge_label,
  certificates_visible,
  default_author
) on public.site_settings to authenticated;

-- 2. Track real content modification timestamps on posts without firing on view-counter increments
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'posts'
      and column_name = 'updated_at'
  ) then
    alter table public.posts add column updated_at timestamptz not null default now();
    update public.posts set updated_at = coalesce(publish_date, created_at, now());
  end if;
end;
$$;

create or replace function public.cms_touch_post_updated_at() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if (to_jsonb(new) - 'views' - 'updated_at') is distinct from (to_jsonb(old) - 'views' - 'updated_at') then
    new.updated_at := clock_timestamp();
  end if;
  return new;
end;
$$;

drop trigger if exists cms_touch_post_updated_at on public.posts;
create trigger cms_touch_post_updated_at
  before update on public.posts
  for each row execute function public.cms_touch_post_updated_at();

create index if not exists posts_updated_idx
  on public.posts (updated_at desc, id)
  where status = 'published' and coalesce(deleted, false) = false;

-- 3. Author profiles for article attribution, bio boxes, and /author/<slug>/ pages
create table if not exists public.authors (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 2 and 120),
  name text not null check (length(btrim(name)) between 2 and 120),
  role text not null default '' check (length(role) <= 120),
  bio text not null default '' check (length(bio) <= 1000),
  avatar_url text check (avatar_url is null or avatar_url = '' or avatar_url ~ '^https://[^[:space:]]+$'),
  website_url text check (website_url is null or website_url = '' or website_url ~ '^https://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.authors enable row level security;
revoke all on public.authors from anon, authenticated;
grant select on public.authors to anon, authenticated, service_role;
grant insert, update, delete on public.authors to authenticated, service_role;

drop policy if exists authors_public_read on public.authors;
create policy authors_public_read on public.authors
  for select to anon, authenticated
  using (true);

drop policy if exists authors_staff_write on public.authors;
create policy authors_staff_write on public.authors
  for all to authenticated
  using ((select public.cms_can_edit()))
  with check ((select public.cms_can_edit()));

drop trigger if exists cms_touch on public.authors;
create trigger cms_touch
  before update on public.authors
  for each row execute function public.cms_touch_updated_at();

insert into public.authors (slug, name, role, bio)
values (
  'uyarcha-team',
  'Uyarcha Team',
  'Editorial & Engineering Team',
  'Engineers and educators publishing practical technology guides, career insights, and structured study resources for students and developers.'
)
on conflict (slug) do nothing;
