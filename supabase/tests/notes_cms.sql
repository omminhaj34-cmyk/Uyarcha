-- Run on an isolated Supabase or PostgreSQL test database after all migrations.
begin;

insert into auth.users (id, email) values
  ('ac000000-0000-0000-0000-000000000001', 'super-admin@example.test'),
  ('ac000000-0000-0000-0000-000000000002', 'editor@example.test'),
  ('ac000000-0000-0000-0000-000000000003', 'contributor@example.test'),
  ('ac000000-0000-0000-0000-000000000004', 'legacy-editor@example.test');
insert into public.profiles (id, role, cms_role) values
  ('ac000000-0000-0000-0000-000000000001', 'admin', null),
  ('ac000000-0000-0000-0000-000000000002', 'editor', 'editor'),
  ('ac000000-0000-0000-0000-000000000003', 'editor', 'contributor'),
  ('ac000000-0000-0000-0000-000000000004', 'editor', null)
on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;

do $test$
declare
  university uuid;
  placement uuid;
  other_placement uuid;
  category uuid;
  module uuid;
  subject constant uuid := 'ac000000-0000-0000-0000-000000000011';
  pdf constant uuid := 'ac000000-0000-0000-0000-000000000012';
  note_id uuid;
  edit_time timestamptz;
  initial_time timestamptz;
  payload jsonb;
  file_path constant text := 'ktu/2019/btech/cse/s1/sql-test/permission-test.pdf';
  drive_links boolean := to_regprocedure('public.normalize_drive_link(text)') is not null;
begin
  select id into strict university from public.universities where slug = 'ktu';
  assert (select count(distinct scheme_id) from public.study_catalog where university_id = university) = 2, 'Both KTU schemes must exist';
  assert (select count(*) from public.study_catalog where university_id = university and semester_id is not null) >= 112, 'All requested branch semesters must exist';
  insert into public.subjects (id, university_id, name, code, slug)
    values (subject, university, 'SQL test subject', 'SQLTEST01', 'sql-test');
  select id into strict category from public.note_categories where slug = 'module-notes';
  insert into public.modules (subject_id, number, name) values (subject, 1, 'Module test') returning id into module;
  insert into public.curriculum_subjects (semester_id, subject_id)
    select semester_id, subject from public.study_catalog where scheme_slug = '2019' and branch_slug = 'cse' and semester_number = 1 limit 1
    returning id into placement;
  insert into public.curriculum_subjects (semester_id, subject_id)
    select semester_id, subject from public.study_catalog where scheme_slug = '2024' and branch_slug = 'it' and semester_number = 2 limit 1
    returning id into other_placement;
  insert into public.media_files (id, bucket, path, name, mime_type, size, uploaded_by)
    values (pdf, 'notes-pdfs', file_path, 'test.pdf', 'application/pdf', 100, 'ac000000-0000-0000-0000-000000000003');
  insert into storage.objects (bucket_id, name) values ('notes-pdfs', file_path);

  payload := jsonb_build_object('title', 'SQL test draft', 'slug', 'sql-test-draft', 'description', 'Graph theory resources', 'content', '<p>Graph theory</p>',
    'subject_id', subject, 'primary_curriculum_id', placement, 'module_id', module, 'category_id', category,
    'file_id', pdf, 'status', 'draft', 'distribution_rights', 'Synthetic integration test fixture', 'allow_download', false);
  if drive_links then payload := payload || '{"external_url":"https://drive.google.com/file/d/Notes_CMS_Regression/view"}'; end if;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"ac000000-0000-0000-0000-000000000001","aal":"aal1"}', true);
  assert not public.is_admin(), 'A password-only legacy admin must have no CMS privileges';
  begin
    perform public.cms_save_note(payload, array[other_placement]);
    raise exception 'AAL1 write was accepted';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', '{"sub":"ac000000-0000-0000-0000-000000000004","aal":"aal2"}', true);
  assert public.cms_role() is null, 'The old profile default must grant no CMS access';

  perform set_config('request.jwt.claims', '{"sub":"ac000000-0000-0000-0000-000000000003","aal":"aal2"}', true);
  begin
    perform public.cms_save_note(payload || '{"status":"published"}', array[other_placement]);
    raise exception 'Contributor published a note';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('notes-pdfs', 'direct-upload.pdf');
    raise exception 'A client bypassed validated Storage upload';
  exception when insufficient_privilege then null;
  end;
  note_id := public.cms_save_note(payload, array[other_placement]);
  select updated_at into strict initial_time from public.notes n where n.id = note_id;
  perform public.cms_note_action(array[note_id], 'review');
  assert exists (select 1 from public.notes n where n.id = note_id and n.review_requested_at is not null), 'Review request must persist';
  assert exists (select 1 from storage.objects o where o.name = file_path), 'A contributor must read their own private draft file';

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  assert not exists (select 1 from public.public_notes where id = note_id), 'Draft leaked through the public projection';
  if drive_links then
    assert not has_function_privilege('anon', 'public.public_note_asset(text,text)', 'EXECUTE');
  else
    assert not exists (select 1 from public.public_note_asset('sql-test-draft', 'pdf')), 'Draft download lookup succeeded';
  end if;
  assert not exists (select 1 from storage.objects o where o.name = file_path), 'Draft leaked through Storage';
  assert not exists (select 1 from public.study_index where path = '/notes/resource/sql-test-draft/'), 'Draft leaked through the sitemap';
  begin
    perform id from public.profiles limit 1;
    if found then raise exception 'Profile data was visible anonymously'; end if;
  exception when insufficient_privilege then null;
  end;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"ac000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
  begin
    perform public.cms_set_role('ac000000-0000-0000-0000-000000000004', 'super_admin');
    raise exception 'An Editor changed a role';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_save_note(payload || jsonb_build_object('id', note_id), array[other_placement], initial_time);
    raise exception 'A stale edit was accepted';
  exception when serialization_failure then null;
  end;
  perform public.cms_note_action(array[note_id], 'publish');
  select updated_at into strict edit_time from public.notes n where n.id = note_id;

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  assert exists (select 1 from public.public_notes where id = note_id), 'Published note must be visible';
  if drive_links then
    assert exists (select 1 from public.public_notes where id = note_id and external_url = payload->>'external_url');
    assert not exists (select 1 from storage.objects o where o.name = file_path), 'Legacy files remain private';
  else
    assert exists (select 1 from storage.objects o where o.name = file_path), 'Published file must be readable';
    assert exists (select 1 from public.public_note_asset('sql-test-draft', 'pdf') a where not a.allow_download), 'Reading must work with download disabled';
  end if;
  assert (select count(*) from public.study_subjects('{"university":"ktu"}', 'graph theory', '', 0, 13) q where q.subject_id = subject) = 2,
    'Topic search must include each assigned curriculum';
  assert exists (select 1 from public.study_resources(other_placement, 'SQLTEST01', 'notes') n where n.id = note_id),
    'Subject code filter must find a note in its secondary curriculum';
  assert exists (select 1 from public.study_index where path = '/notes/resource/sql-test-draft/'), 'The sitemap needs the live note';
  assert not public.record_study_event('note_download', note_id), 'A disabled download must not increment the count';
  assert public.record_study_event('note_view', note_id), 'First view should count';
  assert not public.record_study_event('note_view', note_id), 'Duplicate view within the rate window should not count';
  assert (select view_count from public.public_notes where id = note_id) = 1, 'Public totals must reflect recorded events';

  reset role;
  assert (select updated_at from public.notes n where n.id = note_id) = edit_time, 'Counting views must not change the edit version';
  if not drive_links then
    begin
      perform public.cms_claim_media(pdf, 'ac000000-0000-0000-0000-000000000001');
      raise exception 'An in-use PDF was claimed for removal';
    exception when foreign_key_violation then null;
    end;
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"ac000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
  assert public.is_admin(), 'The previous admin role must still work after MFA';
  assert (select count(*) from public.cms_users('example.test', 0)) >= 4, 'Authorized account listing must work';
  perform public.cms_note_action(array[note_id], 'archive');

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  assert not exists (select 1 from public.public_notes where id = note_id), 'Archiving must immediately revoke public reads';
  assert not exists (select 1 from storage.objects o where o.name = file_path), 'Archiving must revoke public Storage access';

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"ac000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
  if drive_links then
    assert cardinality(public.cms_note_action(array[note_id], 'delete')) = 0, 'Deleting a linked note must leave stored files alone';
  else
    assert pdf = any(public.cms_note_action(array[note_id], 'delete')), 'Deleting a note must return detached media for cleanup';
  end if;
  reset role;
  assert (public.cms_claim_media(pdf, 'ac000000-0000-0000-0000-000000000001')).removal_pending, 'An unused file must be claimable';
end
$test$;

rollback;
