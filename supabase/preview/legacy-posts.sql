-- Bootstrap a blank preview project before the historical Uyarcha migrations.
-- The existing production project already has this table.
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null,
  content text not null,
  excerpt text not null default '',
  category text not null default 'General',
  image text,
  author text,
  created_at timestamptz not null default now()
);
