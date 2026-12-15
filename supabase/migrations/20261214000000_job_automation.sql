begin;
set local lock_timeout = '5s';
set local statement_timeout = '90s';

do $$
begin
  if to_regclass('vault.decrypted_secrets') is null
    or to_regprocedure('extensions.hmac(bytea,bytea,text)') is null then
    raise exception 'Job automation requires Supabase Vault and pgcrypto';
  end if;
end;
$$;

alter table public.jobs
  add column if not exists logo_url text,
  add column if not exists source_url text,
  add column if not exists application_deadline date,
  add column if not exists last_verified_at timestamptz,
  add column if not exists jobposting_details jsonb;

alter table public.jobs drop constraint if exists jobs_employment_type_check;
alter table public.jobs add constraint jobs_employment_type_check
  check (employment_type in ('Full-time', 'Part-time', 'Internship', 'Contract')) not valid;

-- Keep model outputs, source identifiers and editorial approval out of public job rows.
create table public.job_automation_reviews (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  source_provider text not null check (source_provider in ('greenhouse', 'lever')),
  source_board text not null check (source_board ~ '^[[:alnum:]_-]{1,80}$'),
  external_job_id text not null check (external_job_id ~ '^[[:alnum:]-]{1,100}$'),
  ai_classification jsonb not null check (jsonb_typeof(ai_classification) = 'object'),
  review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'rejected')),
  verified_url text,
  verified_at timestamptz,
  application_deadline date,
  link_state text not null default 'unverified' check (link_state in ('verified', 'closed', 'invalid', 'unverified')),
  verification_event_ms bigint,
  posting_details jsonb,
  unique (source_provider, source_board, external_job_id)
);
alter table public.job_automation_reviews enable row level security;
revoke all on public.job_automation_reviews from public, anon, authenticated;
grant select on public.job_automation_reviews to authenticated;
create policy cms_job_review_read on public.job_automation_reviews for select to authenticated
  using ((select public.cms_can_edit()));

alter policy cms_public_jobs on public.jobs using (
  status = 'published' and (published_at is null or published_at <= now())
  and (application_deadline is null or application_deadline >= (now() at time zone 'Asia/Kolkata')::date)
  and (source_url is null or last_verified_at >= now() - interval '7 days')
);

create function public.uyarcha_job_name(value text) returns text
language sql immutable set search_path = pg_catalog as $$
  select btrim(regexp_replace(lower(value), '[^[:alnum:]]+', ' ', 'g'));
$$;

create function public.uyarcha_job_url(value text) returns text
language sql immutable set search_path = pg_catalog as $$
  with url as (select split_part(btrim(value), '#', 1) as href),
  parsed as (
    select regexp_replace(lower(substring(href from '^https?://[^/?]+')), '^https?://', '') as host,
      rtrim(split_part(regexp_replace(href, '^https?://[^/?]+', '', 'i'), '?', 1), '/') as path,
      (select string_agg(parameter, '&' order by parameter)
        from regexp_split_to_table(substring(href from '\?(.*)$'), '&') parameter
        where parameter <> '' and parameter !~* '^(utm_[^=]*|gh_src|lever-source|ref|source)=') as query
    from url
  )
  select regexp_replace(host, '^boards(\.eu)?\.greenhouse\.io$', 'job-boards\1.greenhouse.io')
    || case when host in ('jobs.lever.co', 'jobs.eu.lever.co') then regexp_replace(path, '/apply$', '') else path end
    || coalesce('?' || query, '') from parsed;
$$;

create index jobs_automation_dedupe_name on public.jobs
  (public.uyarcha_job_name(company_name), public.uyarcha_job_name(title));
create index jobs_automation_dedupe_url on public.jobs (public.uyarcha_job_url(application_url));

create function public.uyarcha_matching_job(p_job public.jobs, p_only_managed boolean) returns boolean
language sql volatile set search_path = pg_catalog as $$
  select exists (
    select 1 from public.jobs existing
    where existing.id is distinct from p_job.id
      and (public.uyarcha_job_url(existing.application_url) = public.uyarcha_job_url(p_job.application_url)
        or (public.uyarcha_job_name(existing.company_name), public.uyarcha_job_name(existing.title)) =
           (public.uyarcha_job_name(p_job.company_name), public.uyarcha_job_name(p_job.title)))
      and (not p_only_managed or exists (
        select 1 from public.job_automation_reviews review where review.job_id = existing.id
      ))
  );
$$;

-- Serialize identity edits and imports, including direct CMS writes that race an import.
create function public.uyarcha_guard_job_review() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
  review public.job_automation_reviews%rowtype;
  identity_changed boolean;
  content_changed boolean;
begin
  identity_changed := tg_op = 'INSERT' or
    row(new.title, new.company_name, new.application_url) is distinct from row(old.title, old.company_name, old.application_url);
  if identity_changed then
    perform pg_advisory_xact_lock(638280541, 1);
  end if;
  if tg_op = 'INSERT' then
    if public.uyarcha_matching_job(new, true) then
      raise exception 'Matching automation listing already exists' using errcode = '23505';
    end if;
    new.last_verified_at := null;
    new.jobposting_details := null;
    return new;
  end if;

  select * into review from public.job_automation_reviews where job_id = old.id;
  if identity_changed and public.uyarcha_matching_job(new, review.job_id is null) then
    raise exception 'Matching job already exists' using errcode = '23505';
  end if;
  if review.job_id is null then
    new.last_verified_at := old.last_verified_at;
    new.jobposting_details := old.jobposting_details;
    return new;
  end if;

  new.source_url := old.source_url;
  content_changed := identity_changed or
    row(new.role, new.description, new.work_arrangement, new.employment_type, new.location, new.image_url, new.logo_url)
    is distinct from row(old.role, old.description, old.work_arrangement, old.employment_type, old.location, old.image_url, old.logo_url);
  if content_changed then
    if new.status = 'published' then
      raise exception 'Save and review the revised draft before publication' using errcode = '23514';
    end if;
    update public.job_automation_reviews set review_status = 'pending', posting_details = null,
      verified_at = case when new.application_url = verified_url then verified_at end,
      link_state = case when new.application_url = verified_url then link_state else 'unverified' end
    where job_id = new.id returning * into review;
  end if;

  new.last_verified_at := review.verified_at;
  new.application_deadline := review.application_deadline;
  if new.status = 'published' and old.status is distinct from 'published' and (
    review.review_status <> 'approved' or review.link_state <> 'verified'
    or new.application_url is distinct from review.verified_url
    or review.verified_at is null or review.verified_at < now() - interval '24 hours'
    or (new.application_deadline is not null and new.application_deadline < (now() at time zone 'Asia/Kolkata')::date)
  ) then
    raise exception 'Approve this draft with a verified current application link before publication' using errcode = '23514';
  end if;
  new.jobposting_details := case when new.status = 'published' then review.posting_details end;
  return new;
end;
$$;

create trigger jobs_automation_guard before insert or update on public.jobs
  for each row execute function public.uyarcha_guard_job_review();

create function public.cms_find_job_duplicates(p_candidates jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not public.cms_can_edit() then raise exception 'CMS Editor with MFA required' using errcode = '42501'; end if;
  if jsonb_typeof(p_candidates) is distinct from 'array' or jsonb_array_length(p_candidates) > 200 then
    raise exception 'Supply a batch of at most 200 candidates' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(candidate.ordinality - 1)
    from jsonb_array_elements(p_candidates) with ordinality candidate(item, ordinality)
    where exists (
      select 1 from public.job_automation_reviews review
      where (review.source_provider, review.source_board, review.external_job_id) =
        (candidate.item->>'source_provider', candidate.item->>'source_board', candidate.item->>'external_job_id')
    ) or public.uyarcha_matching_job(jsonb_populate_record(null::public.jobs, candidate.item - 'id'), false)
  ), '[]'::jsonb);
end;
$$;

create function public.cms_import_job_draft(p_job jsonb, p_metadata jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  job public.jobs%rowtype;
  provider text := p_metadata->>'source_provider';
  board text := p_metadata->>'source_board';
  external_id text := p_metadata->>'external_job_id';
  expected_url text;
begin
  if not public.cms_can_edit() then raise exception 'CMS Editor with MFA required' using errcode = '42501'; end if;
  if provider is null or provider not in ('greenhouse', 'lever') or board is null or board !~ '^[[:alnum:]_-]{1,80}$'
    or external_id is null or external_id !~ '^[[:alnum:]-]{1,100}$' then
    raise exception 'Invalid source identity' using errcode = '22023';
  end if;
  job := jsonb_populate_record(null::public.jobs, p_job - 'id');
  expected_url := case provider
    when 'greenhouse' then '^https://(boards|job-boards)(\.eu)?\.greenhouse\.io/' || board || '/jobs/' || external_id || '$'
    when 'lever' then '^https://jobs(\.eu)?\.lever\.co/' || board || '/' || external_id || '(/apply)?$'
  end;
  if job.application_url is null or job.application_url !~ expected_url
    or job.source_url is distinct from job.application_url
    or coalesce(length(btrim(job.title)), 0) not between 1 and 250
    or coalesce(length(btrim(job.company_name)), 0) not between 1 and 160
    or coalesce(length(btrim(job.location)), 0) not between 1 and 400
    or coalesce(length(btrim(job.description)), 0) not between 1 and 28000
    or coalesce(length(btrim(job.role)), 0) not between 1 and 160
    or job.application_deadline < (now() at time zone 'Asia/Kolkata')::date
    or coalesce(length((p_metadata->'ai_classification')::text), 0) not between 2 and 10000 then
    raise exception 'Invalid automation draft' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(638280541, 1);
  if exists (select 1 from public.job_automation_reviews r
    where (r.source_provider, r.source_board, r.external_job_id) = (provider, board, external_id))
    or public.uyarcha_matching_job(job, false) then
    return jsonb_build_object('state', 'duplicate');
  end if;

  insert into public.jobs (title, company_name, role, description, location, work_arrangement, employment_type,
    application_url, source_url, application_deadline, status, published_at, image_url, logo_url)
  values (job.title, job.company_name, job.role, job.description, job.location, job.work_arrangement, job.employment_type,
    job.application_url, job.source_url, job.application_deadline, 'draft', null, null, null)
  returning id into job.id;
  insert into public.job_automation_reviews(job_id, source_provider, source_board, external_job_id,
    ai_classification, application_deadline)
  values (job.id, provider, board, external_id, p_metadata->'ai_classification', job.application_deadline);
  return jsonb_build_object('state', 'saved', 'id', job.id);
end;
$$;

create function public.cms_record_job_verification(p_id uuid, p_url text, p_state text,
  p_checked_ms bigint, p_proof text, p_deadline date default null) returns boolean
language plpgsql security definer set search_path = pg_catalog as $$
declare
  job public.jobs%rowtype;
  previous_event bigint;
  checked_at timestamptz;
  verifier_key text;
  signed_message text;
  expected_proof text;
begin
  if not public.cms_can_edit() then raise exception 'CMS Editor with MFA required' using errcode = '42501'; end if;
  if p_url is null or length(p_url) > 2000 or p_state is null
    or p_state not in ('verified', 'closed', 'invalid', 'unverified')
    or p_checked_ms is null or p_checked_ms not between
      floor(extract(epoch from clock_timestamp()) * 1000)::bigint - 300000
      and floor(extract(epoch from clock_timestamp()) * 1000)::bigint + 30000
    or p_proof is null or p_proof !~ '^[0-9a-f]{64}$' then
    raise exception 'A current engine verification proof is required' using errcode = '42501';
  end if;
  select decrypted_secret into verifier_key from vault.decrypted_secrets where name = 'uyarcha-job-verifier';
  if verifier_key is null or verifier_key !~ '^[0-9a-f]{64}$' then
    raise exception 'The engine verifier is not configured' using errcode = '55000';
  end if;
  signed_message := concat_ws('|', p_id::text, encode(convert_to(p_url, 'UTF8'), 'hex'),
    p_state, coalesce(to_char(p_deadline, 'YYYY-MM-DD'), ''), p_checked_ms::text);
  expected_proof := encode(extensions.hmac(convert_to(signed_message, 'UTF8'), decode(verifier_key, 'hex'), 'sha256'), 'hex');
  if p_proof <> expected_proof then raise exception 'Invalid engine verification proof' using errcode = '42501'; end if;

  select * into job from public.jobs where id = p_id for update;
  select verification_event_ms into previous_event from public.job_automation_reviews where job_id = p_id;
  if job.id is null or not found then
    raise exception 'Automation listing not found' using errcode = 'P0002';
  end if;
  if previous_event is not null and previous_event >= p_checked_ms then
    raise exception 'A newer link check has already been recorded' using errcode = '40001';
  end if;
  if job.application_url is distinct from p_url then
    raise exception 'Application link changed. Run verification again' using errcode = '40001';
  end if;
  if p_state = 'verified' and p_url is distinct from job.source_url then
    raise exception 'Restore the original employer link before verification' using errcode = '22023';
  end if;
  checked_at := case when p_state = 'verified' then to_timestamp(p_checked_ms / 1000.0) end;

  update public.job_automation_reviews set link_state = p_state, verification_event_ms = p_checked_ms,
    verified_at = case when p_state = 'unverified' then verified_at else checked_at end,
    verified_url = case when p_state = 'unverified' then verified_url when checked_at is not null then p_url end,
    application_deadline = case when p_state = 'verified' then coalesce(p_deadline, application_deadline)
      else application_deadline end,
    review_status = case when p_state in ('closed', 'invalid') and review_status <> 'rejected' then 'pending' else review_status end
  where job_id = p_id;
  update public.jobs set
    status = case when p_state in ('closed', 'invalid') then 'draft' else job.status end,
    updated_at = clock_timestamp()
  where id = p_id;
  return true;
end;
$$;

create function public.cms_job_review_action(p_id uuid, p_action text, p_expected_at timestamptz,
  p_posting jsonb default null) returns boolean
language plpgsql security definer set search_path = pg_catalog as $$
declare
  job public.jobs%rowtype;
  review public.job_automation_reviews%rowtype;
begin
  if not public.cms_can_edit() then raise exception 'CMS Editor with MFA required' using errcode = '42501'; end if;
  select * into job from public.jobs where id = p_id for update;
  select * into review from public.job_automation_reviews where job_id = p_id;
  if job.id is null or review.job_id is null then raise exception 'Automation listing not found' using errcode = 'P0002'; end if;
  if job.updated_at is distinct from p_expected_at then
    raise exception 'The job changed. Refresh it before taking action' using errcode = '40001';
  end if;

  if p_action = 'approve' then
    if job.status <> 'draft' or review.link_state <> 'verified' or job.application_url is distinct from review.verified_url
      or review.verified_at is null or review.verified_at < now() - interval '24 hours'
      or job.application_deadline < (now() at time zone 'Asia/Kolkata')::date then
      raise exception 'Verify the application link before approving the draft' using errcode = '23514';
    end if;
    if p_posting is not null and (
      jsonb_typeof(p_posting) <> 'object'
      or p_posting->>'country' is distinct from 'IN'
      or coalesce(p_posting->>'date_posted', '') !~ '^\d{4}-\d{2}-\d{2}$'
      or (p_posting->>'date_posted')::date > (now() at time zone 'Asia/Kolkata')::date
      or (job.work_arrangement <> 'Remote' and coalesce(length(btrim(p_posting->>'city')), 0) not between 1 and 120)
    ) then
      raise exception 'Enter the source posting date and a verified location for structured data' using errcode = '22023';
    end if;
    update public.job_automation_reviews set review_status = 'approved',
      posting_details = case when p_posting is not null then jsonb_build_object(
        'country', 'IN', 'city', nullif(btrim(p_posting->>'city'), ''), 'date_posted', p_posting->>'date_posted'
      ) end where job_id = p_id;
  elsif p_action = 'reject' and job.status = 'draft' then
    update public.job_automation_reviews set review_status = 'rejected', posting_details = null where job_id = p_id;
  elsif p_action = 'publish' and job.status = 'draft' and review.review_status = 'approved' then
    update public.jobs set status = 'published', published_at = now(), updated_at = clock_timestamp() where id = p_id;
    return true;
  else
    raise exception 'Select a valid action for this draft' using errcode = '23514';
  end if;
  update public.jobs set updated_at = clock_timestamp() where id = p_id;
  return true;
end;
$$;

revoke all on function public.uyarcha_job_name(text), public.uyarcha_job_url(text),
  public.uyarcha_matching_job(public.jobs, boolean), public.uyarcha_guard_job_review()
  from public, anon, authenticated;

-- Direct edits also maintain the expression indexes.
grant execute on function public.uyarcha_job_name(text), public.uyarcha_job_url(text) to authenticated;

revoke all on function public.cms_find_job_duplicates(jsonb), public.cms_import_job_draft(jsonb, jsonb), public.cms_record_job_verification(uuid, text, text, bigint, text, date),
  public.cms_job_review_action(uuid, text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.cms_find_job_duplicates(jsonb), public.cms_import_job_draft(jsonb, jsonb), public.cms_record_job_verification(uuid, text, text, bigint, text, date),
  public.cms_job_review_action(uuid, text, timestamptz, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
