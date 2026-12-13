-- Run after the legacy reconciliation on an isolated database.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  admin constant uuid := 'b5000000-0000-0000-0000-000000000001';
  editor constant uuid := 'b5000000-0000-0000-0000-000000000002';
  public_post uuid;
  draft_post uuid;
  created_tag uuid;
  default_job public.jobs;
  scoped_post_tags boolean;
begin
  assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts'
    and column_name = 'readTime' and data_type = 'text' and is_nullable = 'YES');
  assert (select count(*) = 3 from pg_class where oid in ('public.categories'::regclass, 'public.tags'::regclass,
    'public.post_tags'::regclass) and relrowsecurity);
  assert (select count(*) = 2 from storage.buckets where id in ('Image', 'images') and public
    and file_size_limit = 5242880 and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']);
  assert exists (select 1 from pg_index where indexrelid = 'public.idx_jobs_status_published_at'::regclass and indisvalid);
  assert exists (select 1 from pg_index where indexrelid = 'public.idx_certificates_public'::regclass and indisvalid);

  insert into auth.users (id, email) values (admin, 'taxonomy-admin@example.test'), (editor, 'taxonomy-editor@example.test');
  insert into public.profiles (id, role, cms_role) values (admin, 'admin', 'super_admin'), (editor, 'editor', 'editor')
  on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;
  insert into public.posts (title, slug, content, status, publish_date) values
    ('Taxonomy public fixture', 'taxonomy-public-fixture', '<p>Public</p>', 'published', timezone('UTC', now())) returning id into public_post;
  insert into public.posts (title, slug, content, status, publish_date) values
    ('Taxonomy draft fixture', 'taxonomy-draft-fixture', '<p>Draft</p>', 'draft', timezone('UTC', now())) returning id into draft_post;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin, 'aal', 'aal1')::text, true);
  begin
    insert into public.tags (name) values ('Unverified MFA fixture');
    raise exception 'An administrator without MFA could create tags';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', editor, 'aal', 'aal2')::text, true);
  insert into public.jobs (title, company_name, role, description)
    values ('Default work fixture', 'Test company', 'Engineer', 'Default values') returning * into default_job;
  assert default_job.work_arrangement = 'Remote' and default_job.employment_type = 'Full-time' and default_job.status = 'draft';
  begin
    insert into public.tags (name) values ('Non-super-admin fixture');
    raise exception 'An editor could manage the legacy taxonomy';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin, 'aal', 'aal2')::text, true);
  insert into public.tags (name) values ('Verified taxonomy fixture') returning id into created_tag;
  insert into public.post_tags (post_id, tag_id) values (public_post, created_tag), (draft_post, created_tag);
  assert (select count(*) = 2 from public.post_tags where tag_id = created_tag);
  select exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'post_tags'
    and policyname = 'cms_public_taxonomy') into scoped_post_tags;

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  assert exists (select 1 from public.post_tags where post_id = public_post and tag_id = created_tag);
  if scoped_post_tags then
    assert not exists (select 1 from public.post_tags where post_id = draft_post and tag_id = created_tag);
  end if;
  assert not exists (select 1 from public.jobs where id = default_job.id);
  assert not exists (select 1 from public.posts where id = draft_post);
end;
$$;

rollback;
