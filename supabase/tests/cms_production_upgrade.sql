-- Run against a disposable Supabase database after the CMS release.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  administrator constant uuid := 'af000000-0000-0000-0000-000000000001';
  editor constant uuid := 'af000000-0000-0000-0000-000000000002';
  contributor constant uuid := 'af000000-0000-0000-0000-000000000003';
  visitor constant uuid := 'af000000-0000-0000-0000-000000000004';
  article_id constant uuid := 'af000000-0000-0000-0000-000000000005';
  job_id constant uuid := 'af000000-0000-0000-0000-000000000006';
  certificate_id constant uuid := 'af000000-0000-0000-0000-000000000007';
  pdf_id constant uuid := 'af000000-0000-0000-0000-000000000008';
  unused_id constant uuid := 'af000000-0000-0000-0000-000000000009';
  pdf_path constant text := 'ktu/2024/btech/cse/s2/release-fixture/preview.pdf';
  note_id uuid;
  fixture_subject uuid;
  placement uuid;
  category uuid;
  rows_affected integer;
  metrics jsonb;
  baseline jsonb;
  results jsonb;
  drive_links boolean := to_regprocedure('public.normalize_drive_link(text)') is not null;
  resource_fields jsonb;
begin
  assert not has_function_privilege('anon', 'public.cms_dashboard()', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.cms_note_action(uuid[],text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.cms_finish_media_removal(uuid,uuid)', 'EXECUTE');
  assert not has_table_privilege('anon', 'public.admin_activity_logs', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.admin_activity_logs', 'INSERT,UPDATE,DELETE');
  assert not has_table_privilege('service_role', 'public.admin_activity_logs', 'INSERT,UPDATE,DELETE');
  assert (select not public from storage.buckets where id = 'notes-pdfs');
  assert (select not public from storage.buckets where id = 'notes-thumbnails');
  assert (select count(*) = 3 from storage.buckets where id in ('blog-images','certificate-images','company-logos') and public);

  insert into auth.users (id, email) values
    (administrator, 'cms-release-admin@example.test'), (editor, 'cms-release-editor@example.test'),
    (contributor, 'cms-release-contributor@example.test'), (visitor, 'cms-release-visitor@example.test');
  insert into public.profiles (id, role, cms_role) values
    (administrator, 'admin', 'super_admin'), (editor, 'editor', 'editor'), (contributor, 'editor', 'contributor'), (visitor, 'editor', null)
  on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;

  select id into strict category from public.note_categories where slug = 'module-notes';
  insert into public.subjects (university_id, name, slug, code)
    select id, 'Secure systems fixture', 'cms-release-fixture', 'REL401' from public.universities where slug = 'ktu'
    returning id into fixture_subject;
  insert into public.curriculum_subjects (semester_id, subject_id)
    select semester_id, fixture_subject from public.study_catalog where university_slug = 'ktu' and scheme_slug = '2024'
      and branch_slug = 'cse' and semester_number = 2 limit 1 returning id into placement;

  set local role service_role;
  perform set_config('request.jwt.claims', '{}', true);
  insert into public.media_files (id, bucket, path, name, mime_type, size, uploaded_by)
  values (pdf_id, 'notes-pdfs', pdf_path, 'Preview.pdf', 'application/pdf', 400, contributor),
    (unused_id, 'notes-pdfs', 'ktu/2024/btech/cse/s2/release-fixture/unused.pdf', 'Unused fixture.pdf', 'application/pdf', 400, contributor);
  insert into storage.objects (bucket_id, name) values ('notes-pdfs', pdf_path);
  insert into public.contact_messages(name, email, subject, message) values
    ('Fixture sender', 'preview@example.test', 'CMS release fixture', 'Test body omitted from the audit log.');
  perform public.cms_claim_media(unused_id, contributor);
  perform public.cms_finish_media_removal(unused_id, contributor);
  perform public.cms_finish_media_removal(unused_id, contributor);

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', administrator, 'aal', 'aal1')::text, true);
  assert public.cms_role() is null;
  begin
    perform public.cms_dashboard();
    raise exception 'Dashboard accepted an AAL1 administrator';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', administrator, 'aal', 'aal2')::text, true);
  assert public.cms_role() = 'super_admin';
  baseline := public.cms_dashboard();
  assert baseline ?& array['articles','jobs','internships','certificates','unread_messages','notes'];
  assert (baseline->>'unread_messages')::bigint > 0;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', contributor, 'aal', 'aal2')::text, true);
  assert public.cms_role() = 'contributor';
  assert public.cms_storage_read('notes-pdfs', pdf_path);
  resource_fields := case when drive_links then '{"external_url":"https://drive.google.com/file/d/CMS_Release_Drive_Fixture/view"}'::jsonb
    else jsonb_build_object('file_id', pdf_id) end;
  note_id := public.cms_save_note(jsonb_build_object('title', 'Secure systems release fixture',
    'description', 'Study resource for secure systems', 'content', '<p>Secure systems study guide</p>',
    'slug', 'cms-release-fixture', 'subject_id', fixture_subject, 'primary_curriculum_id', placement,
    'category_id', category, 'distribution_rights', 'Disposable fixture') || resource_fields, array[placement], null);
  assert (public.cms_dashboard()->>'notes')::bigint = 1;
  assert not (public.cms_dashboard() ? 'articles');
  assert not exists (select 1 from public.admin_activity_logs where actor_id is distinct from contributor);
  assert exists (select 1 from public.admin_activity_logs where entity_id = note_id::text and action = 'create' and actor_id = contributor);
  assert (select count(*) = 1 from public.admin_activity_logs where entity_id = unused_id::text and action = 'delete' and actor_id = contributor);
  begin
    perform public.cms_note_action(array[note_id], 'publish');
    raise exception 'Contributor could publish a note';
  exception when insufficient_privilege then null;
  end;

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  assert not public.cms_storage_read('notes-pdfs', pdf_path);
  assert not exists (select 1 from storage.objects where name = pdf_path);
  assert not exists (select 1 from public.public_notes where id = note_id);
  begin
    insert into storage.objects (bucket_id, name) values ('Image', 'anonymous-release-fixture.jpg');
    raise exception 'Anonymous legacy upload was accepted';
  exception when insufficient_privilege then null;
  end;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', editor, 'aal', 'aal2')::text, true);
  insert into public.posts (id,title,slug,content,author,status) values
    (article_id, 'CMS release fixture article', 'cms-release-fixture-article', '<p>Test article.</p>', 'Editorial fixture', 'draft');
  update public.posts set excerpt = 'Edited article.' where id = article_id;
  update public.posts set status = 'scheduled', publish_date = now() + interval '1 day' where id = article_id;
  assert public.global_search('cms release fixture article', 'articles')->'items' = '[]'::jsonb;
  update public.posts set status = 'published', publish_date = now() - interval '1 day' where id = article_id;
  assert public.global_search('release fixture ART', 'articles')->'items'->0->>'id' = article_id::text;
  update public.posts set status = 'draft' where id = article_id;
  delete from public.posts where id = article_id;
  get diagnostics rows_affected = row_count;
  assert rows_affected = 0, 'Editor can change an article but permanent deletion requires Super Admin';

  insert into public.jobs (id,title,company_name,role,description,work_arrangement,employment_type,application_url,status)
  values (job_id, 'KTU Recruitment fixture', 'APJ Abdul Kalam Technological University (KTU)', 'Engineer',
    'Release fixture', 'Hybrid', 'Full-time', null, 'draft');
  update public.jobs set location = 'Kochi', status = 'published', published_at = now() where id = job_id;
  insert into public.certificates (id,title,issuer,description,is_public)
    values (certificate_id, 'Foundations of Cybersecurity', 'Google', 'CMS release certificate fixture', true);
  update public.certificates set is_public = false where id = certificate_id;
  assert not exists (select 1 from jsonb_array_elements(public.global_search('Foundations of Cybersecurity','certificates')->'items') item
    where item->>'id' = certificate_id::text);
  update public.certificates set is_public = true where id = certificate_id;
  perform public.cms_note_action(array[note_id], 'publish');
  insert into storage.objects (bucket_id, name) values ('Image', 'editor-release-fixture.svg');
  metrics := public.cms_dashboard();
  assert (metrics->>'jobs')::bigint = (baseline->>'jobs')::bigint + 1;
  assert (metrics->>'certificates')::bigint = (baseline->>'certificates')::bigint + 1;
  assert (metrics->>'articles')::bigint = (baseline->>'articles')::bigint + 1;
  assert (metrics->>'published')::bigint = (baseline->>'published')::bigint + 1;
  assert not (metrics ? 'unread_messages');
  assert exists (select 1 from public.admin_activity_logs where entity_id = article_id::text and actor_id = editor
    and action = 'publish' and metadata->>'previous_status' = 'scheduled' and metadata->'changed_fields' ? 'status');

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  if drive_links then
    assert not public.cms_storage_read('notes-pdfs', pdf_path);
    assert exists (select 1 from public.public_notes where id = note_id and external_url = resource_fields->>'external_url');
  else
    assert public.cms_storage_read('notes-pdfs', pdf_path);
    assert exists (select 1 from public.public_note_asset('cms-release-fixture', 'pdf') where path = pdf_path);
  end if;
  assert exists (select 1 from jsonb_array_elements(public.global_search('kTu','jobs')->'items') item where item->>'id' = job_id::text);
  assert exists (select 1 from jsonb_array_elements(public.global_search('FOUNDATIONS of cybersec','certificates')->'items') item where item->>'id' = certificate_id::text);
  assert public.global_search('REL401','notes')->'counts'->>'notes' = '1';
  assert not exists (select 1 from public.posts where id = article_id);
  perform public.increment_views(article_id);

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', visitor, 'aal', 'aal2')::text, true);
  assert not exists (select 1 from public.admin_activity_logs);
  update public.jobs set description = 'Unauthorized edit' where id = job_id;
  get diagnostics rows_affected = row_count;
  assert rows_affected = 0;
  begin
    update public.profiles set cms_role = 'super_admin' where id = visitor;
    raise exception 'A signed-in user could assign their own CMS role';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_set_role(visitor, 'super_admin');
    raise exception 'The role RPC accepted an unauthorized caller';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', administrator, 'aal', 'aal2')::text, true);
  assert coalesce((select views from public.posts where id = article_id), 0) = 0, 'The public counter cannot update a draft';
  delete from public.posts where id = article_id;
  delete from public.jobs where id = job_id;
  delete from public.certificates where id = certificate_id;
  assert (select array_agg(action order by action) from public.admin_activity_logs where entity_id = article_id::text) =
    array['create','delete','publish','schedule','unpublish','update']::text[];
  assert exists (select 1 from public.admin_activity_logs where entity_id = job_id::text and actor_id = administrator and action = 'delete');
  assert exists (select 1 from public.admin_activity_logs where entity_id = certificate_id::text and action = 'unpublish');
  assert exists (select 1 from public.admin_activity_logs where entity_id = note_id::text and action = 'publish');
  assert (public.cms_dashboard()->>'articles')::bigint = (baseline->>'articles')::bigint;
  results := public.global_search('cms release fixture article','all');
  assert results->'items' = '[]'::jsonb;
  reset role;
end;
$$;

rollback;
