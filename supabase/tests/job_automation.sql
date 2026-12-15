-- Run on a disposable database with all existing Uyarcha migrations applied.
begin;

select vault.create_secret(repeat('5', 64), 'uyarcha-job-verifier')
where not exists (select 1 from vault.decrypted_secrets where name = 'uyarcha-job-verifier');

create function pg_temp.sign_job_check(job uuid, url text, state text, checked_ms bigint) returns text
language sql security definer set search_path = pg_catalog as $$
  select encode(extensions.hmac(
    convert_to(concat_ws('|', job::text, encode(convert_to(url, 'UTF8'), 'hex'), state, '', checked_ms::text), 'UTF8'),
    decode(decrypted_secret, 'hex'), 'sha256'
  ), 'hex')
  from vault.decrypted_secrets where name = 'uyarcha-job-verifier';
$$;

insert into auth.users (id, email) values
  ('ad140000-0000-0000-0000-000000000001', 'jobs-editor@example.test'),
  ('ad140000-0000-0000-0000-000000000002', 'jobs-contributor@example.test');

insert into public.profiles (id, role, cms_role) values
  ('ad140000-0000-0000-0000-000000000001', 'editor', 'editor'),
  ('ad140000-0000-0000-0000-000000000002', 'editor', 'contributor')
on conflict (id) do update set role = excluded.role, cms_role = excluded.cms_role;

do $$
declare
  saved_id uuid;
  version timestamptz;
  checked_ms bigint;
  proof text;
  source text := 'https://job-boards.greenhouse.io/test-board/jobs/100';
  draft jsonb := jsonb_build_object('title', 'Quality Engineer', 'company_name', 'Fixture Co.',
    'role', 'QA Engineer', 'description', 'Review CI checks and maintain test cases for the product team.',
    'location', 'Kochi, India', 'work_arrangement', 'Hybrid', 'employment_type', 'Contract',
    'application_url', source, 'source_url', source, 'status', 'published', 'image_url', 'not allowed');
  metadata jsonb := '{"source_provider":"greenhouse","source_board":"test-board","external_job_id":"100","ai_classification":{"fresher_eligibility":"review"}}';
begin
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"ad140000-0000-0000-0000-000000000002","aal":"aal2"}', true);
  begin
    perform public.cms_import_job_draft(draft, metadata);
    raise exception 'Contributor imported a draft';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', '{"sub":"ad140000-0000-0000-0000-000000000001","aal":"aal1"}', true);
  begin
    perform public.cms_import_job_draft(draft, metadata);
    raise exception 'AAL1 editor imported a draft';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', '{"sub":"ad140000-0000-0000-0000-000000000001","aal":"aal2"}', true);
  saved_id := (public.cms_import_job_draft(draft, metadata)->>'id')::uuid;
  assert saved_id is not null, 'An MFA editor can insert a draft';
  assert (select status = 'draft' and image_url is null and published_at is null from public.jobs where id = saved_id);
  assert (public.cms_import_job_draft(draft, metadata)->>'state') = 'duplicate';
  assert public.cms_find_job_duplicates(jsonb_build_array(draft, draft || jsonb_build_object(
    'title', 'Different job', 'application_url', 'https://example.test/jobs/new'))) = '[0]'::jsonb;
  assert (public.cms_import_job_draft(draft || jsonb_build_object('title', 'Another title'), metadata)->>'state') = 'duplicate';
  assert (public.cms_import_job_draft(draft || jsonb_build_object('company_name', ' fixture co ',
    'application_url', 'https://boards.greenhouse.io/test-board/jobs/101', 'source_url', 'https://boards.greenhouse.io/test-board/jobs/101'),
    metadata || '{"external_job_id":"101"}')->>'state') = 'duplicate';

  begin
    insert into public.jobs (title, company_name, role, description, application_url, status)
    values ('Manual job', 'Example', 'QA', 'Manual entry', 'https://boards.greenhouse.io/test-board/jobs/100?utm_source=here', 'published');
    raise exception 'Direct CMS insert bypassed duplicate protection';
  exception when unique_violation then null;
  end;

  set local role anon;
  assert not exists (select 1 from public.jobs where id = saved_id), 'Draft must be private';
  assert not has_table_privilege('anon', 'public.job_automation_reviews', 'SELECT');
  assert not has_function_privilege('anon', 'public.cms_import_job_draft(jsonb,jsonb)', 'EXECUTE');
  set local role authenticated;

  begin
    update public.jobs set status = 'published' where id = saved_id;
    raise exception 'Direct update bypassed approval';
  exception when check_violation then null;
  end;
  select updated_at into version from public.jobs where id = saved_id;
  begin
    perform public.cms_job_review_action(saved_id, 'approve', version);
    raise exception 'An unverified draft got approved';
  exception when check_violation then null;
  end;

  perform public.cms_job_review_action(saved_id, 'reject', version);
  assert (select review_status = 'rejected' from public.job_automation_reviews where job_id = saved_id);
  update public.jobs set description = 'Reviewed employer-specific responsibilities', updated_at = clock_timestamp() where id = saved_id;
  assert (select review_status = 'pending' from public.job_automation_reviews where job_id = saved_id);
  checked_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  proof := pg_temp.sign_job_check(saved_id, source, 'verified', checked_ms);
  begin
    perform public.cms_record_job_verification(saved_id, source, 'verified', checked_ms, repeat('0', 64));
    raise exception 'Verification accepted without valid engine proof';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_record_job_verification(saved_id, source, 'closed', checked_ms, proof);
    raise exception 'Verification proof did not bind the recorded state';
  exception when insufficient_privilege then null;
  end;
  perform public.cms_record_job_verification(saved_id, source, 'verified', checked_ms, proof);
  begin
    perform public.cms_record_job_verification(saved_id, source, 'verified', checked_ms, proof);
    raise exception 'A replayed verification proof was accepted';
  exception when serialization_failure then null;
  end;
  select updated_at into version from public.jobs where id = saved_id;
  perform public.cms_job_review_action(saved_id, 'approve', version,
    jsonb_build_object('country', 'IN', 'city', 'Kochi', 'date_posted', current_date));
  begin
    perform public.cms_job_review_action(saved_id, 'publish', version);
    raise exception 'Stale review version was accepted';
  exception when serialization_failure then null;
  end;
  select updated_at into version from public.jobs where id = saved_id;
  perform public.cms_job_review_action(saved_id, 'publish', version);
  assert (public.cms_import_job_draft(draft, metadata)->>'state') = 'duplicate', 'Published rows also block imports';

  set local role anon;
  assert (select status = 'published' and jobposting_details->>'city' = 'Kochi' from public.jobs where id = saved_id);
  set local role authenticated;
  perform pg_sleep(.005);
  checked_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  perform public.cms_record_job_verification(saved_id, source, 'closed', checked_ms,
    pg_temp.sign_job_check(saved_id, source, 'closed', checked_ms));
  set local role anon;
  assert not exists (select 1 from public.jobs where id = saved_id), 'Closed listing must become private';

  set local role authenticated;
  insert into public.jobs (title, company_name, role, description, status, application_deadline)
    values ('Expired manual fixture', 'Fixture Inc', 'Engineering', 'A manual job', 'published', current_date - 3);
  set local role anon;
  assert not exists (select 1 from public.jobs where title = 'Expired manual fixture'), 'Past deadline must hide the listing';
end;
$$;

rollback;
