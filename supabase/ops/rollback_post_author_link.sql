-- Reversible rollback for 20261221000001_post_author_link.sql

drop index if exists public.posts_author_id_idx;
alter table public.posts drop column if exists author_id;
