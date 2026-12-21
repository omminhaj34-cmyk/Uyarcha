-- Link public.posts to public.authors via author_id without altering post content or auth/RLS.
-- Reversible via supabase/ops/rollback_post_author_link.sql

insert into public.authors (slug, name, role, bio)
values (
  'uyarcha-team',
  'Uyarcha Team',
  'Editorial & Engineering Team',
  'Engineers and educators publishing practical technology guides, career insights, and structured study resources for students and developers.'
)
on conflict (slug) do nothing;

alter table public.posts
  add column if not exists author_id uuid references public.authors(id) on delete set null;

create index if not exists posts_author_id_idx
  on public.posts (author_id);

do $$
declare
  v_default_author_id uuid;
  v_has_touch_trigger boolean;
begin
  select id into v_default_author_id
  from public.authors
  where slug = 'uyarcha-team'
  limit 1;

  select exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'posts'
      and t.tgname = 'cms_touch_post_updated_at'
  ) into v_has_touch_trigger;

  if v_has_touch_trigger then
    alter table public.posts disable trigger cms_touch_post_updated_at;
  end if;

  begin
    if v_default_author_id is not null then
      update public.posts
      set author_id = v_default_author_id
      where author_id is null
        and lower(btrim(coalesce(author, ''))) in ('', 'uyarcha editorial', 'uyarcha team');
    end if;

    update public.posts p
    set author_id = a.id
    from public.authors a
    where p.author_id is null
      and (
        lower(btrim(coalesce(p.author, ''))) = lower(a.name)
        or lower(btrim(coalesce(p.author, ''))) = a.slug
      );
  exception
    when others then
      if v_has_touch_trigger then
        alter table public.posts enable trigger cms_touch_post_updated_at;
      end if;
      raise;
  end;

  if v_has_touch_trigger then
    alter table public.posts enable trigger cms_touch_post_updated_at;
  end if;
end;
$$;
