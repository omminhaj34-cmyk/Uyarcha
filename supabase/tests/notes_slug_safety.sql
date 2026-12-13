-- Run after the optional Notes metadata and slug migrations on an isolated database.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  editor constant uuid := 'b3000000-0000-0000-0000-000000000001';
  required jsonb := '{"title":"Study guide", "description":"Review the examples", "content":"<p>Worked examples</p>"}';
  fixture record;
  note_id uuid;
  long_title text := repeat('A', 117) || '-BC extra';
  public_note uuid;
  public_link text := 'https://drive.google.com/file/d/Slug_Safety_Public/view';
  edited_at timestamptz;
begin
  insert into auth.users (id, email) values (editor, 'slug-editor@example.test');
  insert into public.profiles (id, role, cms_role) values (editor, 'editor', 'editor')
  on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;
  assert not has_function_privilege('anon', 'public.cms_save_note(jsonb,uuid[],timestamptz)', 'EXECUTE');

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', editor, 'aal', 'aal2')::text, true);
  for fixture in select * from (values
    (1, '  LINEAR Algebra 101  ', null, 'linear-algebra-101'),
    (2, 'LINEAR Algebra 101', '', 'linear-algebra-101-2'),
    (3, 'Crème brûlée Ａ & Résumé!', U&'\00a0\2003', 'creme-brulee-a-resume'),
    (4, 'മലയാളം പഠന കുറിപ്പുകൾ', null, 'note'),
    (5, 'മലയാളം പഠന കുറിപ്പുകൾ', '', 'note-2'),
    (6, '✨ / ???', null, 'note-3'),
    (7, 'CON', null, 'con-note'),
    (8, 'Alternate title', U&'\00a0custom-study-guide\2003', 'custom-study-guide'),
    (9, 'Different title', 'custom-study-guide', 'custom-study-guide-2'),
    (10, long_title, null, repeat('a', 117) || '-bc'),
    (11, long_title, null, repeat('a', 117) || '-2')
  ) as notes(number, title, custom_slug, expected_slug) order by number loop
    note_id := public.cms_save_note(required || jsonb_strip_nulls(jsonb_build_object(
      'title', fixture.title, 'slug', fixture.custom_slug,
      'external_url', 'https://drive.google.com/drive/folders/Slug_Safety_' || fixture.number
    )));
    assert (select slug = fixture.expected_slug and status = 'draft' and subject_id is null and category_id is null
      from public.notes where id = note_id), format('Expected %s for fixture %s', fixture.expected_slug, fixture.number);
  end loop;

  begin
    perform public.cms_save_note(required || jsonb_build_object('slug', 'Invalid__slug', 'external_url', public_link));
    raise exception 'Invalid custom slug was accepted';
  exception when check_violation then
    assert sqlerrm like 'Use up to 120 lowercase%';
  end;
  begin
    perform public.cms_save_note(required || jsonb_build_object('slug', 123, 'external_url', public_link));
    raise exception 'A numeric slug was accepted';
  exception when check_violation then
    assert sqlerrm = 'Enter a URL slug as text or leave it blank';
  end;

  public_note := public.cms_save_note(required || jsonb_build_object(
    'title', 'Original Study Title', 'status', 'published', 'external_url', public_link));
  select updated_at into strict edited_at from public.notes where id = public_note;
  perform public.cms_save_note(required || jsonb_build_object('id', public_note, 'title', 'Revised Study Title',
    'status', 'published', 'slug', U&'\2003\00a0', 'external_url', public_link), p_expected => edited_at);
  assert (select slug = 'original-study-title' and title = 'Revised Study Title'
    and canonical_url = 'https://uyarcha.tech/notes/resource/original-study-title/' from public.public_notes where id = public_note);
  select updated_at into strict edited_at from public.notes where id = public_note;
  begin
    perform public.cms_save_note(required || jsonb_build_object('id', public_note, 'status', 'published',
      'slug', 'replacement-url', 'external_url', public_link), p_expected => edited_at);
    raise exception 'Published URL was changed';
  exception when check_violation then
    assert sqlerrm like 'This note already has a published URL%';
  end;

  perform public.cms_note_action(array[public_note], 'unpublish');
  select updated_at into strict edited_at from public.notes where id = public_note;
  begin
    perform public.cms_save_note(required || jsonb_build_object('id', public_note,
      'slug', 'replacement-url', 'external_url', public_link), p_expected => edited_at);
    raise exception 'Unpublishing made an existing public URL editable';
  exception when check_violation then
    assert sqlerrm like 'This note already has a published URL%';
  end;
  perform public.cms_save_note(required || jsonb_build_object('id', public_note, 'external_url', public_link), p_expected => edited_at);
  perform public.cms_note_action(array[public_note], 'publish');
  assert (select slug = 'original-study-title' from public.public_notes where id = public_note);

  begin
    perform 'Invalid__slug'::public.cms_slug;
    raise exception 'The slug domain admitted an invalid value';
  exception when check_violation then
    assert sqlerrm like '%cms_slug_check%';
  end;
end;
$$;

rollback;
