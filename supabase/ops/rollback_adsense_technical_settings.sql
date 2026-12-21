-- Reversible rollback for 20261221000000_adsense_technical_settings.sql

drop policy if exists authors_staff_write on public.authors;
drop policy if exists authors_public_read on public.authors;
drop trigger if exists cms_touch on public.authors;
drop table if exists public.authors;

drop trigger if exists cms_touch_post_updated_at on public.posts;
drop function if exists public.cms_touch_post_updated_at();
drop index if exists public.posts_updated_idx;
alter table public.posts drop column if exists updated_at;

alter table public.site_settings
  drop column if exists footer_tagline,
  drop column if exists jobs_label,
  drop column if exists certificates_badge_label,
  drop column if exists certificates_visible,
  drop column if exists default_author;
