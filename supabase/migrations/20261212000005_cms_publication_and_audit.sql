begin;

-- Production predates both of these optional legacy fields.
alter table public.posts add column if not exists author text;
alter table public.certificates add column if not exists is_public boolean default true;
-- The existing job editor and tracked schema allow an opening without an apply link.
alter table public.jobs alter column application_url drop not null;

-- These are the content tables used by the CMS. Replace policies that apply to
-- API clients so a permissive legacy policy cannot override the CMS roles.
do $$
declare
  content_table text;
  old_policy record;
begin
  foreach content_table in array array['posts', 'jobs', 'certificates'] loop
    for old_policy in select policyname from pg_policies
      where schemaname = 'public' and tablename = content_table
        and roles && array['public', 'anon', 'authenticated']::name[]
    loop
      execute format('drop policy %I on public.%I', old_policy.policyname, content_table);
    end loop;

    execute format('alter table public.%I enable row level security', content_table);
    execute format('revoke all on public.%I from public, anon, authenticated', content_table);
    execute format('grant select on public.%I to anon, authenticated', content_table);
    execute format('grant insert, update, delete on public.%I to authenticated', content_table);
    execute format('create policy cms_editor_read on public.%I for select to authenticated using ((select public.cms_can_edit()))', content_table);
    execute format('create policy cms_editor_insert on public.%I for insert to authenticated with check ((select public.cms_can_edit()))', content_table);
    execute format('create policy cms_editor_update on public.%I for update to authenticated using ((select public.cms_can_edit())) with check ((select public.cms_can_edit()))', content_table);
    execute format('create policy cms_super_admin_delete on public.%I for delete to authenticated using ((select public.is_admin()))', content_table);
  end loop;
end;
$$;

create policy cms_public_posts on public.posts for select to anon, authenticated
  using (status in ('published', 'scheduled') and deleted is not true and publish_date <= timezone('UTC', now()));
create policy cms_public_jobs on public.jobs for select to anon, authenticated
  using (status = 'published' and (published_at is null or published_at <= now()));
create policy cms_public_certificates on public.certificates for select to anon, authenticated
  using (is_public is not false);

-- A public reader can increment only the view counter for a visible article.
-- Direct writes to the articles table remain subject to the CMS policies.
create or replace function public.increment_views(post_id uuid) returns void
language sql security definer set search_path = pg_catalog as $$
  update public.posts set views = least(coalesce(views, 0)::bigint + 1, 2147483647)
  where id = post_id and status in ('published', 'scheduled') and deleted is not true
    and publish_date <= timezone('UTC', now());
$$;
revoke all on function public.increment_views(uuid) from public, anon, authenticated;
grant execute on function public.increment_views(uuid) to anon, authenticated;

-- Existing public URLs in the legacy image bucket still work. Keep the scoped
-- Editor upload path and Super Admin maintenance for the legacy image names.
drop policy if exists "Allow public uploads 164ncr_0" on storage.objects;
drop policy if exists "Allow public uploads 164ncr_1" on storage.objects;
drop policy if exists "Public can view images" on storage.objects;
create policy cms_legacy_image_select on storage.objects for select to authenticated
  using (bucket_id in ('Image', 'images') and (select public.cms_can_edit()));
create policy cms_legacy_image_anon_insert_guard on storage.objects as restrictive for insert to anon
  with check (bucket_id not in ('Image', 'images'));
create policy cms_legacy_image_staff_insert_guard on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('Image', 'images') or (select public.cms_can_edit()));
drop policy if exists "Admins can update images" on storage.objects;
drop policy if exists "Admins can delete images" on storage.objects;
create policy cms_legacy_image_update on storage.objects for update to authenticated
  using (bucket_id in ('Image', 'images') and (select public.is_admin()))
  with check (bucket_id in ('Image', 'images') and (select public.is_admin()));
create policy cms_legacy_image_delete on storage.objects for delete to authenticated
  using (bucket_id in ('Image', 'images') and (select public.is_admin()));

-- Supabase projects can grant EXECUTE directly to API roles by default.
-- Revoke those grants as well as the PostgreSQL PUBLIC grant.
revoke all on function public.cms_dashboard(), public.cms_analytics(), public.cms_media_usage(),
  public.cms_academic_options(text), public.cms_save_note(jsonb, uuid[], timestamptz),
  public.cms_note_action(uuid[], text), public.cms_users(text, integer), public.cms_set_role(uuid, text)
  from public, anon;
revoke all on function public.cms_claim_media(uuid, uuid) from public, anon, authenticated;
revoke all on function public.cms_touch_updated_at(), public.cms_preserve_parent(), public.cms_check_curriculum(),
  public.cms_note_fields(), public.cms_guard_article_deletion(), public.cms_guard_media_references()
  from public, anon, authenticated;

create or replace function public.cms_dashboard() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  cms_access text := public.cms_role();
  can_edit boolean := cms_access in ('super_admin', 'editor');
  result jsonb;
  job_counts jsonb;
begin
  if cms_access is null then raise exception 'CMS access requires MFA' using errcode = '42501'; end if;

  select jsonb_build_object(
    'notes', count(*), 'published', count(*) filter (where status = 'published' and published_at <= now()),
    'scheduled', count(*) filter (where status = 'published' and published_at > now()),
    'drafts', count(*) filter (where status = 'draft'), 'archived', count(*) filter (where status = 'archived'),
    'reviews', count(*) filter (where status = 'draft' and review_requested_at is not null),
    'downloads', coalesce(sum(download_count), 0)
  ) into result from public.notes where can_edit or created_by = auth.uid();

  if can_edit then
    select jsonb_build_object('jobs', count(*) filter (where employment_type is distinct from 'Internship'),
      'internships', count(*) filter (where employment_type = 'Internship')) into job_counts from public.jobs;
    result := result || job_counts || jsonb_build_object(
      'articles', (select count(*) from public.posts where deleted is not true),
      'certificates', (select count(*) from public.certificates)
    );
  end if;
  if cms_access = 'super_admin' then
    result := result || jsonb_build_object('unread_messages', (select count(*) from public.contact_messages where status = 'unread'));
  end if;
  return result;
end;
$$;

alter table public.admin_activity_logs add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.admin_activity_logs add constraint cms_activity_metadata_object check (jsonb_typeof(metadata) = 'object');
alter table public.admin_activity_logs add constraint cms_activity_identity_check check (
  length(btrim(action)) between 1 and 80 and length(btrim(entity)) between 1 and 80 and length(btrim(entity_id)) between 1 and 128
);
revoke all on public.admin_activity_logs from public, anon, authenticated, service_role;
grant select on public.admin_activity_logs to authenticated;
create policy cms_activity_scope on public.admin_activity_logs as restrictive for select to authenticated
  using ((select public.cms_can_edit()) or (actor_id = (select auth.uid()) and (select public.cms_role()) = 'contributor'));

create or replace function public.cms_audit() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
  recorded jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  previous jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  actor uuid := auth.uid();
  verb text;
  previous_status text := previous->>'status';
  new_status text := recorded->>'status';
  changed_fields jsonb;
begin
  -- Log staff changes to the inbox without copying message content or delivery updates.
  if tg_table_name = 'contact_messages' and (actor is null or tg_op <> 'UPDATE') then return null; end if;

  if tg_table_name = 'media_files' and actor is null then
    if tg_op = 'INSERT' then actor := (recorded->>'uploaded_by')::uuid;
    elsif tg_op = 'DELETE' then actor := nullif(current_setting('uyarcha.media_removal_actor', true), '')::uuid;
    elsif recorded - 'removal_pending' = previous - 'removal_pending' then return null;
    end if;
  end if;
  if actor is not null and not exists (select 1 from auth.users where id = actor) then actor := null; end if;

  if tg_table_name = 'certificates' then
    if tg_op = 'UPDATE' then previous_status := case when previous->>'is_public' = 'false' then 'private' else 'published' end; end if;
    new_status := case when recorded->>'is_public' = 'false' then 'private' else 'published' end;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_agg(key order by key) into changed_fields from jsonb_each(recorded)
    where value is distinct from previous->key and key not in ('views', 'view_count', 'download_count', 'updated_at', 'search_document');
    if changed_fields is null then return null; end if;
  end if;

  verb := case
    when tg_op = 'INSERT' then 'create'
    when tg_op = 'DELETE' then 'delete'
    when tg_table_name = 'posts' and recorded->>'deleted' = 'true' and previous->>'deleted' is distinct from 'true' then 'delete'
    when tg_table_name = 'notes' and new_status = 'archived' and new_status is distinct from previous_status then 'archive'
    when tg_table_name in ('notes', 'posts', 'jobs', 'certificates') and new_status is distinct from previous_status then
      case when new_status = 'published' then 'publish' when new_status = 'scheduled' then 'schedule'
        when previous_status in ('published', 'scheduled') then 'unpublish' else 'update' end
    when tg_table_name = 'notes' and recorded->>'review_requested_at' is not null
      and recorded->>'review_requested_at' is distinct from previous->>'review_requested_at' then 'requested review'
    else 'update'
  end;

  insert into public.admin_activity_logs (actor_id, action, entity, entity_id, label, metadata)
  values (actor, verb, tg_table_name, recorded->>'id',
    case when tg_table_name <> 'contact_messages' then left(coalesce(recorded->>'title', recorded->>'name'), 200) end,
    jsonb_strip_nulls(jsonb_build_object('operation', lower(tg_op), 'previous_status', previous_status,
      'status', case when tg_op <> 'DELETE' then new_status end, 'changed_fields', changed_fields)));
  return null;
end;
$$;
revoke all on function public.cms_audit() from public, anon, authenticated;

-- Media deletion crosses Storage and PostgreSQL requests. The verified Edge
-- Function passes the actor to this service-only finalization step.
create function public.cms_finish_media_removal(p_id uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform set_config('uyarcha.media_removal_actor', p_actor::text, true);
  delete from public.media_files where id = p_id and removal_pending;
end;
$$;
revoke all on function public.cms_finish_media_removal(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cms_finish_media_removal(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
