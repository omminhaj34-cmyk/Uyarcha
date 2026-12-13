-- Run against an isolated database with the Drive Notes migration installed.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  editor constant uuid := 'b1000000-0000-0000-0000-000000000001';
  contributor constant uuid := 'b1000000-0000-0000-0000-000000000002';
  visitor constant uuid := 'b1000000-0000-0000-0000-000000000003';
  legacy_file constant uuid := 'b1000000-0000-0000-0000-000000000004';
  legacy_path constant text := 'ktu/2024/btech/cse/s2/drive-notes-test/legacy.pdf';
  drive_url constant text := 'https://drive.google.com/file/d/Drive_Notes_Fixture_01/view?resourcekey=0-NotesFixture';
  fixture_subject uuid;
  first_placement uuid;
  second_placement uuid;
  fixture_category uuid;
  fixture_module uuid;
  legacy_note uuid;
  linked_note uuid;
  second_note uuid;
  draft_note uuid;
  note_payload jsonb;
  updated timestamptz;
  first_item uuid;
  second_item uuid;
begin
  assert public.normalize_drive_link(' https://DRIVE.GOOGLE.COM/open?id=Drive_Notes_Fixture_01&resourcekey=0-NotesFixture&usp=sharing ') = drive_url;
  assert public.normalize_drive_link('https://drive.google.com/drive/u/1/folders/FolderFixture?usp=sharing') =
    'https://drive.google.com/drive/folders/FolderFixture';
  assert public.normalize_drive_link('https://docs.google.com/document/d/DocumentFixture/edit?tab=t.0') =
    'https://docs.google.com/document/d/DocumentFixture/view';
  assert public.normalize_drive_link('https://drive.google.com.example.test/file/d/Drive_Notes_Fixture_01/view') is null;
  assert public.normalize_drive_link('https://drive.google.com@evil.test/file/d/Drive_Notes_Fixture_01/view') is null;
  assert public.normalize_drive_link('https://drive.google.com\evil.test/file/d/Drive_Notes_Fixture_01/view') is null;
  assert public.normalize_drive_link('https://drive.google.com/file/d/../view') is null;
  assert public.normalize_drive_link('http://drive.google.com/file/d/Drive_Notes_Fixture_01/view') is null;
  assert public.normalize_drive_link('https://drive.google.com/redirect?q=https://example.test') is null;
  assert not has_function_privilege('anon', 'public.public_note_asset(text,text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.public_note_asset(text,text)', 'EXECUTE');
  assert not has_table_privilege('anon', 'public.notes', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.notes', 'INSERT,UPDATE,DELETE');

  insert into auth.users (id,email) values (editor,'drive-editor@example.test'),
    (contributor,'drive-contributor@example.test'), (visitor,'drive-visitor@example.test');
  insert into public.profiles (id, role, cms_role) values (editor,'editor','editor'),
    (contributor,'editor','contributor'), (visitor,'editor',null)
  on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;

  select id into strict fixture_category from public.note_categories where slug = 'textbooks' and kind = 'textbooks';
  insert into public.subjects (university_id,name,code,slug) select id,'Computational study fixture','DRIVE401','drive-notes-fixture'
    from public.universities where slug = 'ktu' returning id into fixture_subject;
  insert into public.modules (subject_id,number,name) values (fixture_subject,3,'Calculus') returning id into fixture_module;
  insert into public.curriculum_subjects (semester_id,subject_id) select semester_id,fixture_subject
    from public.study_catalog where university_slug = 'ktu' and scheme_slug = '2024' and branch_slug = 'cse' and semester_number = 2 limit 1
    returning id into first_placement;
  insert into public.curriculum_subjects (semester_id,subject_id) select semester_id,fixture_subject
    from public.study_catalog where university_slug = 'ktu' and scheme_slug = '2024' and branch_slug = 'civil' and semester_number = 7 limit 1
    returning id into second_placement;

  insert into public.media_files (id,bucket,path,name,mime_type,size,uploaded_by)
    values (legacy_file,'notes-pdfs',legacy_path,'Legacy.pdf','application/pdf',100,contributor);
  insert into storage.objects (bucket_id,name) values ('notes-pdfs',legacy_path);
  insert into public.notes (title,slug,subject_id,primary_curriculum_id,category_id,file_id,file_path,file_size,status,published_at,distribution_rights)
    values ('Historical PDF fixture','drive-legacy-fixture',fixture_subject,first_placement,fixture_category,legacy_file,
      legacy_path,100,'published',now()-interval '2 days','Fixture rights') returning id into legacy_note;
  insert into public.note_curricula (note_id,curriculum_subject_id,subject_id) values (legacy_note,first_placement,fixture_subject);

  note_payload := jsonb_build_object('title','Calc textbook fixture','slug','drive-calculus-fixture','description','Partial search fixture',
    'content','<p>Calculus textbook material</p>',
    'subject_id',fixture_subject,'primary_curriculum_id',first_placement,'category_id',fixture_category,'module_id',fixture_module,
    'distribution_rights','Fixture rights','external_url','https://drive.google.com/open?id=Drive_Notes_Fixture_01&resourcekey=0-NotesFixture&usp=sharing',
    'file_id',legacy_file,'status','draft');

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub',editor,'aal','aal1')::text,true);
  begin
    perform public.cms_save_note(note_payload,array[first_placement]);
    raise exception 'AAL1 saved a resource';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub',visitor,'aal','aal2')::text,true);
  begin
    perform public.cms_save_note(note_payload,array[first_placement]);
    raise exception 'Ordinary authenticated user saved a resource';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub',contributor,'aal','aal2')::text,true);
  linked_note := public.cms_save_note(note_payload,array[first_placement,second_placement]);
  assert (select external_url = drive_url and file_id is null from public.notes where id = linked_note);
  begin
    perform public.cms_note_action(array[linked_note],'publish');
    raise exception 'Contributor published a resource';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_save_note(note_payload || '{"slug":"drive-duplicate-fixture","external_url":"https://docs.google.com/document/d/Drive_Notes_Fixture_01/edit"}',array[first_placement]);
    raise exception 'A variant of the same Drive resource was accepted';
  exception when unique_violation then
    assert sqlerrm like 'This Google Drive resource is already in Notes%';
  end;
  begin
    perform public.cms_save_note(note_payload || '{"slug":"drive-invalid-fixture","external_url":"https://example.test/links"}',array[first_placement]);
    raise exception 'Non-Google URL was accepted';
  exception when invalid_parameter_value then null;
  end;

  set local role anon;
  perform set_config('request.jwt.claims','{}',true);
  assert not exists (select 1 from public.public_notes where id = linked_note);
  assert (select external_url is null and file_size = 100 from public.public_notes where id = legacy_note);
  assert not exists (select 1 from storage.objects where name = legacy_path), 'Legacy published PDFs must remain private';

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub',editor,'aal','aal2')::text,true);
  perform public.cms_note_action(array[linked_note],'publish');
  select updated_at into strict updated from public.notes where id = linked_note;
  begin
    perform public.cms_save_note(note_payload || jsonb_build_object('id',linked_note,'status','published'),array[second_placement], updated - interval '1 second');
    raise exception 'Stale edit was accepted';
  exception when serialization_failure then null;
  end;
  perform public.cms_save_note(note_payload || jsonb_build_object('id',linked_note,'status','published','description','Edited calculus resource'),
    array[first_placement,second_placement], updated);
  assert exists (select 1 from public.admin_activity_logs where entity_id = linked_note::text and actor_id = editor and action = 'publish');
  assert exists (select 1 from public.admin_activity_logs where entity_id = linked_note::text and actor_id = editor
    and action = 'update' and metadata->'changed_fields' ? 'description');
  assert public.cms_storage_read('notes-pdfs',legacy_path), 'Authorized staff can still access the preserved legacy asset';
  second_note := public.cms_save_note(note_payload || jsonb_build_object('title','Calc handbook fixture','slug','drive-calculus-second',
    'status','published','external_url','https://drive.google.com/drive/folders/AnotherDriveFixture'),array[first_placement]);
  draft_note := public.cms_save_note(note_payload || jsonb_build_object('title','Calc scheduled fixture','slug','drive-calculus-future',
    'status','published','published_at',now()+interval '1 day','external_url','https://drive.google.com/file/d/FutureDriveFixture/view'),array[first_placement]);

  set local role anon;
  perform set_config('request.jwt.claims','{}',true);
  assert (select external_url = drive_url from public.public_notes where id = linked_note);
  assert not exists (select 1 from public.public_notes where id = draft_note);
  assert (select count(*) = 1 from public.study_resource_page('{"university":"ktu","scheme":"2024","course":"btech","branch":"civil","semester":"7","subject":"drive-notes-fixture"}', 'cAlC', 'textbooks', 3)
    where id = linked_note);
  assert not exists (select 1 from public.study_resource_page('{"branch":"civil"}', 'calc', 'textbooks', 2));
  assert not exists (select 1 from public.study_resource_page('{"subject":"drive-notes-fixture"}', 'calc', 'pyq'));
  select id into strict first_item from public.study_resource_page('{"subject":"drive-notes-fixture"}', 'calc', 'textbooks', 3, 0, 1);
  select id into strict second_item from public.study_resource_page('{"subject":"drive-notes-fixture"}', 'calc', 'textbooks', 3, 1, 1);
  assert first_item <> second_item;
  assert not exists (select 1 from public.study_resource_page('{"subject":"drive-notes-fixture"}', 'calc', 'textbooks', 3, 2, 1));
  assert public.global_search('calC textbook', 'notes')->'items'->0->>'id' = linked_note::text;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub',editor,'aal','aal2')::text,true);
  perform public.cms_note_action(array[linked_note],'unpublish');
  perform public.cms_note_action(array[second_note],'archive');
  assert exists (select 1 from public.admin_activity_logs where entity_id = linked_note::text and action = 'unpublish');
  assert exists (select 1 from public.admin_activity_logs where entity_id = second_note::text and action = 'archive');
  set local role anon;
  perform set_config('request.jwt.claims','{}',true);
  assert not exists (select 1 from public.study_resource_page('{"subject":"drive-notes-fixture"}', 'calc', 'textbooks', 3));
  assert (public.global_search('calC textbook', 'notes')->'counts'->>'notes')::integer = 0;
  reset role;

  assert (select file_id = legacy_file and file_path = legacy_path and file_size = 100 from public.notes where id = legacy_note);
  assert exists (select 1 from storage.objects where name = legacy_path);
end;
$$;

rollback;
