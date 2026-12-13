-- Run after 20261213000000 on an isolated database.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  editor constant uuid := 'b2000000-0000-0000-0000-000000000001';
  contributor constant uuid := 'b2000000-0000-0000-0000-000000000002';
  first_semester uuid;
  next_semester uuid;
  university uuid;
  different_university uuid;
  note_type uuid;
  test_subject uuid;
  placement uuid;
  next_placement uuid;
  study_module uuid;
  unclassified uuid;
  partial_note uuid;
  academic_note uuid;
  scheduled_note uuid;
  changed_at timestamptz;
  required jsonb := '{"title":"Four fields only", "description":"Review the basics", "content":"<p>Study with <strong>topology</strong></p>",
    "external_url":"https://drive.google.com/open?id=FourFieldsFile&usp=sharing"}';
begin
  insert into auth.users (id, email) values (editor, 'four-fields-editor@example.test'), (contributor, 'four-fields-contributor@example.test');
  insert into public.profiles (id, role, cms_role) values (editor, 'editor', 'editor'), (contributor, 'editor', 'contributor')
  on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;
  select distinct university_id, semester_id into strict university, first_semester from public.study_catalog
    where university_slug = 'ktu' and scheme_slug = '2024' and branch_slug = 'cse' and semester_number = 2;
  select distinct semester_id into strict next_semester from public.study_catalog
    where university_id = university and scheme_slug = '2024' and branch_slug = 'civil' and semester_number = 7;
  select id into strict note_type from public.note_categories where slug = 'module-notes';
  insert into public.universities (slug, name, abbreviation) values ('four-fields-university', 'Independent university', 'IU') returning id into different_university;

  assert not has_function_privilege('anon', 'public.cms_save_note(jsonb,uuid[],timestamptz)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.cms_add_note_subject(uuid,uuid,uuid,text,text)', 'EXECUTE');
  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', contributor, 'aal', 'aal2')::text, true);
  begin
    perform public.cms_add_note_subject(university, first_semester, null, 'Shared mathematics fixture', 'MATH000');
    raise exception 'A contributor managed subjects';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_save_note(required || '{"status":"published"}');
    raise exception 'A contributor published a note';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', editor, 'aal', 'aal2')::text, true);
  unclassified := public.cms_save_note(required);
  assert (select status = 'draft' and allow_index and not is_featured and author is null and source is null and distribution_rights is null
    and subject_id is null and primary_curriculum_id is null and category_id is null and slug = 'four-fields-only'
    from public.notes n where id = unclassified);
  assert (select university_name is null and category_name is null from public.cms_notes_with_context where id = unclassified);
  assert not exists (select 1 from public.public_notes where id = unclassified);
  assert not exists (select 1 from public.study_index where path = '/notes/resource/four-fields-only/');
  select updated_at into strict changed_at from public.notes where id = unclassified;
  perform public.cms_save_note(required || jsonb_build_object('id', unclassified, 'tags', array['graph-colouring']), p_expected => changed_at);
  perform public.cms_note_action(array[unclassified], 'publish');

  begin
    perform public.cms_save_note(required - 'title');
    raise exception 'A missing title was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.cms_save_note(required || '{"description":" \t\n"}');
    raise exception 'An empty description was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.cms_save_note(required || '{"content":"<p>&nbsp;<br></p><script>bad</script>"}');
    raise exception 'Empty rich text was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.cms_save_note(required - 'external_url');
    raise exception 'A missing Drive link was accepted';
  exception when invalid_parameter_value then null;
  end;

  partial_note := public.cms_save_note(required || jsonb_build_object('status', 'published', 'semester_id', first_semester,
    'external_url', 'https://drive.google.com/drive/folders/PartialNoteFolder'));
  assert (select slug = 'four-fields-only-2' and subject_id is null and category_id is null from public.notes n where id = partial_note);

  select created.id, created.curriculum_id into strict test_subject, placement
    from public.cms_add_note_subject(university, first_semester, null, 'Shared mathematics fixture', 'math000') created;
  select created.curriculum_id into strict next_placement from public.cms_add_note_subject(university, next_semester, test_subject) created;
  assert placement <> next_placement;
  assert (select curriculum_id = next_placement and code = 'MATH000'
    from public.cms_add_note_subject(university, next_semester, null, 'Shared mathematics fixture', 'math000'));
  assert (select code = 'MATH000' and curriculum_id = placement from public.cms_curriculum_options('subject', first_semester) where id = test_subject);
  assert (select curriculum_id = next_placement from public.cms_curriculum_options('subject', next_semester) where id = test_subject);
  assert not exists (select 1 from public.cms_curriculum_options('university_subject', different_university) where id = test_subject);
  begin
    perform public.cms_add_note_subject(different_university, first_semester, null, 'Wrong campus', 'WRONG001');
    raise exception 'A subject was assigned across universities';
  exception when check_violation then null;
  end;
  assert not exists (select 1 from public.subjects where code = 'WRONG001');

  insert into public.modules (subject_id, number, name) values (test_subject, 2, 'Applied mathematics') returning id into study_module;
  academic_note := public.cms_save_note(required || jsonb_build_object('title', 'Shared Mathematics', 'status', 'published',
    'external_url', 'https://drive.google.com/drive/folders/FullAcademicFolder', 'subject_id', test_subject, 'primary_curriculum_id', placement,
    'module_id', study_module, 'category_id', note_type, 'academic_year', '2026–27', 'exam_session', 'December',
    'author', 'Example Author', 'source', 'Class material', 'distribution_rights', 'Permission granted', 'is_featured', true,
    'slug', 'manual-mathematics', 'seo_title', 'Engineering mathematics notes', 'seo_description', 'A shared resource',
    'og_image', 'https://uyarcha.tech/favicon.jpeg', 'allow_index', false), array[next_placement]);
  scheduled_note := public.cms_save_note(required || jsonb_build_object('title', 'Scheduled review', 'published_at', now() + interval '1 day',
    'external_url', 'https://drive.google.com/file/d/FutureFourFieldNote/view'));
  perform public.cms_note_action(array[scheduled_note], 'publish');
  assert (select published_at > now() from public.notes where id = scheduled_note);

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  assert (select seo_title = title and seo_description = description and published_at = now()
    and canonical_url = 'https://uyarcha.tech/notes/resource/four-fields-only/' and author is null and subject_name is null and category_name is null
    from public.public_notes where id = unclassified);
  assert exists (select 1 from public.study_index where path = '/notes/resource/four-fields-only/');
  assert not exists (select 1 from public.study_index where path = '/notes/resource/scheduled-review/');
  assert not exists (select 1 from public.study_index where path = '/notes/resource/manual-mathematics/');
  assert exists (select 1 from public.study_resource_page('{}', '', '') where id = unclassified);
  assert exists (select 1 from public.study_resource_page('{}', 'four fields', '') where id = unclassified);
  assert exists (select 1 from public.study_resource_page('{}', 'review the basics', '') where id = unclassified);
  assert exists (select 1 from public.study_resource_page('{}', 'topology', '') where id = unclassified);
  assert exists (select 1 from public.study_resource_page('{}', 'graph-colouring', '') where id = unclassified);
  assert public.global_search('topology', 'notes')->'items' @> jsonb_build_array(jsonb_build_object('id', unclassified));
  assert not exists (select 1 from public.study_resource_page('{"university":"ktu"}', '', '') where id = unclassified);
  assert not exists (select 1 from public.study_resource_page('{}', '', 'notes') where id = unclassified);
  assert exists (select 1 from public.study_resource_page('{"university":"ktu","branch":"cse","semester":"2"}', '', '') where id = partial_note);
  assert not exists (select 1 from public.study_resource_page('{"university":"ktu","branch":"civil"}', '', '') where id = partial_note);
  assert exists (select 1 from public.study_resource_page('{"university":"ktu","branch":"civil","semester":"7"}', '', 'notes', 2) where id = academic_note);
  assert (select is_featured and module_number = 2 and subject_code = 'MATH000' and author = 'Example Author'
    and category_kind = 'notes' and external_url = 'https://drive.google.com/drive/folders/FullAcademicFolder'
    and slug = 'manual-mathematics' and seo_title = 'Engineering mathematics notes' and seo_description = 'A shared resource' and not allow_index
    from public.public_notes where id = academic_note);

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', editor, 'aal', 'aal2')::text, true);
  perform public.cms_note_action(array[unclassified], 'unpublish');
  assert not exists (select 1 from public.public_notes where id = unclassified);
  assert not exists (select 1 from public.study_index where path = '/notes/resource/four-fields-only/');
end;
$$;

rollback;
