-- Run on an isolated database with the Notes and global search migrations.
-- Use a fixture-specific search term so existing public content does not affect the expected counts.
begin;

insert into public.posts (title, slug, content, excerpt, category, seo_description, tags, status, publish_date, deleted)
values
  ('Introduction to networking', 'search-fixture-public', '<p>Public article fixture.</p>', 'Network fundamentals',
    'Security fundamentals', 'Entry-level training for a security team', array['uyarchaCybersecurityFixture', 'routing'], 'published', now() - interval '1 day', false),
  ('UyarchaCybersecurityFixture article draft', 'search-fixture-draft', '<p>Draft fixture.</p>', 'Draft article', 'Technology', '',
    '{}', 'draft', now() - interval '1 day', false),
  ('UyarchaCybersecurityFixture future article', 'search-fixture-future', '<p>Future fixture.</p>', 'Future article', 'Technology', '',
    '{}', 'published', now() + interval '1 day', false),
  ('UyarchaCybersecurityFixture deleted article', 'search-fixture-deleted', '<p>Deleted fixture.</p>', 'Deleted article', 'Technology', '',
    '{}', 'published', now() - interval '1 day', true);

insert into public.jobs (title, company_name, role, description, location, work_arrangement, employment_type, application_url, status, published_at)
values
  ('Security operations analyst', 'Skyline Test Company', 'Network defense', 'UyarchaCybersecurityFixture and incident response',
    'Kochi', 'Hybrid', 'Internship', 'https://example.test/job', 'published', now() - interval '1 day'),
  ('UyarchaCybersecurityFixture private job', 'Test Company', 'Engineering', 'Unpublished role', 'Kochi',
    'Hybrid', 'Internship', 'https://example.test/job', 'draft', null),
  ('UyarchaCybersecurityFixture future job', 'Test Company', 'Engineering', 'Future role', 'Kochi',
    'Hybrid', 'Internship', 'https://example.test/job', 'published', now() + interval '1 day');

insert into public.certificates (title, issuer, description, is_public, pricing_type, price, currency)
values
  ('Threat analysis course', 'Redwood Test Academy', 'Practice UyarchaCybersecurityFixture analysis', true, 'paid', 150, 'INR'),
  ('UyarchaCybersecurityFixture private certificate', 'Test Academy', 'Private certificate', false, 'free', null, 'INR');

do $test$
declare
  university uuid;
  placement uuid;
  other_placement uuid;
  category uuid;
  module uuid;
  subject constant uuid := 'ae000000-0000-0000-0000-000000000011';
  pdf constant uuid := 'ae000000-0000-0000-0000-000000000012';
  published_note constant uuid := 'ae000000-0000-0000-0000-000000000013';
  admin_account constant uuid := 'ae000000-0000-0000-0000-000000000014';
  result jsonb;
  first_page jsonb;
  second_page jsonb;
begin
  insert into auth.users (id, email) values (admin_account, 'global-search-admin@example.test');
  insert into public.profiles (id, role, cms_role) values (admin_account, 'admin', 'super_admin')
  on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;

  select id into strict university from public.universities where slug = 'ktu';
  select id into strict category from public.note_categories where slug = 'module-notes';
  insert into public.subjects (id, university_id, name, code, slug)
    values (subject, university, 'UyarchaCybersecurityFixture foundations', 'SEC401', 'global-search-fixture');
  insert into public.modules (subject_id, number, name)
    values (subject, 3, 'Key vault laboratory') returning id into module;
  insert into public.curriculum_subjects (semester_id, subject_id)
    select semester_id, subject from public.study_catalog where scheme_slug = '2024' and branch_slug = 'cse' and semester_number = 2 limit 1
    returning id into placement;
  insert into public.curriculum_subjects (semester_id, subject_id)
    select semester_id, subject from public.study_catalog where scheme_slug = '2024' and branch_slug = 'civil' and semester_number = 7 limit 1
    returning id into other_placement;
  insert into public.media_files (id, bucket, path, name, mime_type, size)
    values (pdf, 'notes-pdfs', 'ktu/2024/btech/cse/s2/global-search-fixture/test.pdf', 'test.pdf', 'application/pdf', 100);
  insert into public.notes (id, title, slug, description, subject_id, primary_curriculum_id, module_id, category_id,
      file_id, file_path, status, published_at, distribution_rights)
    values (published_note, 'Encryption reference', 'global-search-fixture', 'Exam preparation and vault checklists',
      subject, placement, module, category, pdf, 'ktu/2024/btech/cse/s2/global-search-fixture/test.pdf',
      'published', now() - interval '1 day', 'Disposable test fixture');
  insert into public.note_curricula (note_id, curriculum_subject_id, subject_id)
    values (published_note, placement, subject), (published_note, other_placement, subject);
  insert into public.notes (title, slug, subject_id, primary_curriculum_id, category_id, status)
    values ('UyarchaCybersecurityFixture draft note', 'global-search-fixture-draft', subject, placement, category, 'draft');

  set local role anon;
  perform set_config('request.jwt.claims', '{}', true);
  result := public.global_search('  uYaRcHaCyBeRsEcU  ');
  assert (result->'counts') = '{"all":4,"articles":1,"jobs":1,"certificates":1,"notes":1}'::jsonb,
    'Combined case-insensitive partial search must count only public records';
  assert jsonb_array_length(result->'items') = 4, 'Multiple placements must not duplicate the note';
  assert result->>'notes_available' = 'true', 'Notes must be discovered from the installed view';
  assert not (result->'items'->0) ? 'document', 'The response must omit the internal search document';

  result := public.global_search('UyarchaCybersecurityFixture', 'jobs');
  assert jsonb_array_length(result->'items') = 1 and result->'items'->0->>'type' = 'jobs';
  assert result->'counts'->>'all' = '4', 'Selecting a category must preserve counts for the other categories';
  assert public.global_search('skyline Kochi Internship network', 'jobs')->'counts'->>'jobs' = '1',
    'Jobs must be searchable across company, location, employment type and role';
  assert public.global_search('Redwood analysis PAID', 'certificates')->'counts'->>'certificates' = '1',
    'Certificate results must include issuer and pricing matches';
  assert public.global_search('network routing fundamentals', 'articles')->'counts'->>'articles' = '1',
    'Article title, description, category and tags must be searchable together';
  assert public.global_search('SEC401 Module 3 CIVIL Semester 7 KTU vault', 'notes')->'counts'->>'notes' = '1',
    'Notes must match the module and alternate academic placements';
  assert public.global_search('curityfixture', 'notes')->'counts'->>'notes' = '1', 'Infix search must match subject names';
  assert public.global_search('UyarchaCybersecurityFixture %', 'all')->'counts'->>'all' = '0', 'SQL wildcard characters must remain literal';
  assert public.global_search('ZQ-unmatched-global-search')->'counts'->>'all' = '0';
  assert public.global_search('x')->'counts'->>'all' = '0';

  result := public.global_search('UyarchaCybersecurityFixture', 'all', 8, 0, true);
  assert (select count(distinct i.value->>'type') from jsonb_array_elements(result->'items') i) = 4,
    'Combined suggestions must represent each category when matches exist';
  first_page := public.global_search('UyarchaCybersecurityFixture', 'all', 1, 0);
  second_page := public.global_search('UyarchaCybersecurityFixture', 'all', 1, 1);
  assert first_page->'items'->0->>'id' <> second_page->'items'->0->>'id', 'Adjacent pages must use stable, distinct results';

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"ae000000-0000-0000-0000-000000000014","aal":"aal2"}', true);
  assert public.is_admin(), 'The authenticated fixture must have access to private CMS records';
  assert public.global_search('UyarchaCybersecurityFixture')->'counts'->>'all' = '4', 'The public search contract must apply even to an administrator';
  reset role;
end;
$test$;

rollback;
