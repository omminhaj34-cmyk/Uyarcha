-- Run against an isolated database after the Notes publication validation migration.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  editor constant uuid := 'b4000000-0000-0000-0000-000000000001';
  file_url constant text := 'https://drive.google.com/file/d/Four_Essentials_File/view';
  folder_url constant text := 'https://drive.google.com/drive/folders/Four_Essentials_Folder';
  essentials jsonb := jsonb_build_object('title', 'Minimal publication fixture', 'description', 'A complete study guide',
    'content', '<p>Practice with eigenbasis examples.</p>', 'external_url', file_url);
  blanks jsonb := '{
    "subject_id":"", "primary_curriculum_id":" ", "category_id":null, "module_id":"\t", "university_id":"",
    "scheme_id":"", "course_id":"", "branch_id":"", "semester_id":"", "subject_code":"", "published_at":"\u00a0\t",
    "distribution_rights":"\u2003", "author":"", "source":"", "tags":"", "academic_year":"", "exam_session":"",
    "slug":" ", "seo_title":"", "seo_description":"", "og_image":"", "canonical_url":"", "allow_index":"", "is_featured":""
  }';
  draft uuid;
  scheduled uuid;
  schedule_time timestamptz := now() + interval '1 hour';
  version timestamptz;
  stored public.notes;
  field text;
begin
  insert into auth.users (id, email) values (editor, 'publication-validation@example.test');
  insert into public.profiles (id, role, cms_role) values (editor, 'editor', 'editor')
  on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;
  assert (select relrowsecurity from pg_class where oid = 'public.notes'::regclass);
  assert not has_table_privilege('authenticated', 'public.notes', 'INSERT,UPDATE');
  assert not has_function_privilege('anon', 'public.cms_note_action(uuid[],text)', 'EXECUTE');

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', editor, 'aal', 'aal2')::text, true);
  foreach field in array array['title', 'description', 'content', 'external_url'] loop
    begin
      perform public.cms_save_note((essentials - field) || '{"status":"published"}');
      raise exception 'Publication allowed a missing %', field;
    exception when check_violation or invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.cms_save_note(essentials || '{"status":"published","external_url":"https://example.test/resource"}');
    raise exception 'Publication allowed a non-Drive URL';
  exception when invalid_parameter_value then null;
  end;

  draft := public.cms_save_note(essentials);
  select updated_at into strict version from public.notes where id = draft and status = 'draft';
  assert not exists (select 1 from public.public_notes where id = draft);
  essentials := essentials || '{"description":"Edited guide with only four fields"}';
  perform public.cms_save_note(essentials || blanks || jsonb_build_object('id', draft), p_expected => version);
  select updated_at into strict version from public.notes where id = draft and description = 'Edited guide with only four fields';
  perform public.cms_save_note(essentials || blanks || jsonb_build_object('id', draft, 'status', 'published'), p_expected => version);

  select * into strict stored from public.notes where id = draft;
  assert stored.status = 'published' and stored.published_at = now() and stored.external_url = file_url;
  assert stored.distribution_rights is null and stored.author is null and stored.source is null and stored.tags = '{}';
  assert num_nonnulls(stored.subject_id, stored.primary_curriculum_id, stored.category_id, stored.module_id,
    stored.university_id, stored.scheme_id, stored.course_id, stored.branch_id, stored.semester_id,
    stored.academic_year, stored.exam_session, stored.seo_title, stored.seo_description, stored.og_image, stored.canonical_url) = 0;
  assert stored.allow_index and not stored.is_featured;

  scheduled := public.cms_save_note(essentials || jsonb_build_object('title', 'Scheduled publication fixture',
    'external_url', folder_url, 'published_at', schedule_time, 'status', 'published'));
  perform public.cms_note_action(array[scheduled], 'publish');
  assert (select published_at = schedule_time and distribution_rights is null and external_url = folder_url from public.notes where id = scheduled);

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  assert (select seo_title = title and seo_description = description and external_url = file_url
    and canonical_url = 'https://uyarcha.tech/notes/resource/minimal-publication-fixture/' and author is null and subject_name is null
    from public.public_notes where id = draft);
  assert exists (select 1 from public.study_resource_page('{}', 'eigenbasis', '') where id = draft);
  assert public.global_search('eigenbasis', 'notes')->'items' @> jsonb_build_array(jsonb_build_object('id', draft));
  assert exists (select 1 from public.study_index where path = '/notes/resource/minimal-publication-fixture/');
  assert not exists (select 1 from public.public_notes where id = scheduled);
  assert not exists (select 1 from public.study_index where path = '/notes/resource/scheduled-publication-fixture/');
  assert not (public.global_search('eigenbasis', 'notes')->'items' @> jsonb_build_array(jsonb_build_object('id', scheduled)));

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', editor, 'aal', 'aal2')::text, true);
  perform public.cms_note_action(array[draft], 'unpublish');
  assert (select status = 'draft' and published_at is null from public.notes where id = draft);
  assert not exists (select 1 from public.public_notes where id = draft);
  assert not exists (select 1 from public.study_index where path = '/notes/resource/minimal-publication-fixture/');
  assert not (public.global_search('eigenbasis', 'notes')->'items' @> jsonb_build_array(jsonb_build_object('id', draft)));
  perform public.cms_note_action(array[draft], 'publish');
  assert (select slug = 'minimal-publication-fixture' and published_at = now() and external_url = file_url
    from public.public_notes where id = draft);
  assert exists (select 1 from public.study_index where path = '/notes/resource/minimal-publication-fixture/');
end;
$$;

rollback;
