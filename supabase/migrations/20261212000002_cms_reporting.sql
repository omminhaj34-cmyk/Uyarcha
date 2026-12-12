begin;

create schema if not exists uyarcha_private;
revoke all on schema uyarcha_private from public, anon, authenticated;
create table uyarcha_private.event_key (
  singleton boolean primary key default true check (singleton),
  value text not null default gen_random_uuid()::text || gen_random_uuid()::text
);
insert into uyarcha_private.event_key default values;

create function public.record_study_event(p_event text, p_target uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  origin text := coalesce(headers->>'cf-connecting-ip', split_part(headers->>'x-forwarded-for', ',', 1), 'unknown');
  fingerprint text;
  added uuid;
  note uuid;
  permitted boolean;
begin
  if p_target is null then return false; end if;
  case p_event
    when 'note_view', 'note_download', 'resource_share' then
      select id into note from public.notes
      where id = p_target and status = 'published' and published_at <= now()
        and (p_event <> 'note_download' or allow_download)
      for no key update;
      permitted := found;
    when 'subject_view' then
      select exists (select 1 from public.subjects where id = p_target) into permitted;
    when 'job_apply_click' then
      select exists (select 1 from public.jobs where id = p_target and status = 'published' and application_url is not null) into permitted;
    when 'certificate_click' then
      select exists (select 1 from public.certificates where id = p_target and coalesce(is_public, true) and verify_url is not null) into permitted;
    else return false;
  end case;
  if not permitted then return false; end if;

  select encode(sha256(convert_to(value || ':' || current_date || ':' || left(btrim(origin), 80), 'UTF8')), 'hex')
  into fingerprint from uyarcha_private.event_key;
  perform pg_advisory_xact_lock(hashtextextended(fingerprint, 0));
  if (select count(*) from public.note_events where source_hash = fingerprint and created_at >= now() - interval '1 minute') >= 60
    then return false; end if;
  insert into public.note_events (note_id, event, target_id, source_hash, window_start)
  values (note, p_event, p_target, fingerprint, date_bin('10 minutes', now(), timestamptz '2000-01-01'))
  on conflict (event, target_id, source_hash, window_start) do nothing returning id into added;
  if added is null then return false; end if;
  if p_event = 'note_view' then
    update public.notes set view_count = view_count + 1 where id = note;
  elsif p_event = 'note_download' then
    update public.notes set download_count = download_count + 1 where id = note;
  end if;
  return true;
end;
$$;
revoke all on function public.record_study_event(text, uuid) from public;
grant execute on function public.record_study_event(text, uuid) to anon, authenticated;

create function public.cms_dashboard()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  editor boolean := public.cms_can_edit();
  result jsonb;
begin
  if public.cms_role() is null then raise exception 'CMS access requires MFA' using errcode = '42501'; end if;
  select jsonb_build_object(
    'notes', count(*), 'published', count(*) filter (where status = 'published' and published_at <= now()),
    'scheduled', count(*) filter (where status = 'published' and published_at > now()),
    'drafts', count(*) filter (where status = 'draft'), 'archived', count(*) filter (where status = 'archived'),
    'reviews', count(*) filter (where status = 'draft' and review_requested_at is not null),
    'downloads', coalesce(sum(download_count), 0)
  ) into result from public.notes where editor or created_by = auth.uid();
  if editor then
    result := result || jsonb_build_object(
      'articles', (select count(*) from public.posts where deleted is not true),
      'jobs', (select count(*) from public.jobs where employment_type <> 'Internship'),
      'internships', (select count(*) from public.jobs where employment_type = 'Internship'),
      'certificates', (select count(*) from public.certificates)
    );
  end if;
  if public.is_admin() then
    result := result || jsonb_build_object('unread_messages', (select count(*) from public.contact_messages where status = 'unread'));
  end if;
  return result;
end;
$$;
revoke all on function public.cms_dashboard() from public;
grant execute on function public.cms_dashboard() to authenticated;

create function public.cms_media_usage()
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog, public as $$
begin
  if public.cms_role() is null then raise exception 'CMS access requires MFA' using errcode = '42501'; end if;
  return (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum(size), 0)) from public.media_files);
end;
$$;
revoke all on function public.cms_media_usage() from public;
grant execute on function public.cms_media_usage() to authenticated;

create function public.cms_analytics()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  since timestamptz := date_trunc('day', now()) - interval '29 days';
  timeline jsonb;
  popular jsonb;
  subjects jsonb;
  jobs jsonb;
  certificates jsonb;
begin
  if not public.is_admin() then raise exception 'Super Admin access required' using errcode = '42501'; end if;
  with dates as (select generate_series(since, date_trunc('day', now()), interval '1 day') as day),
  counts as (
    select date_trunc('day', created_at) as day,
      count(*) filter (where event = 'note_view') as views,
      count(*) filter (where event = 'note_download') as downloads,
      count(*) filter (where event = 'job_apply_click') as applies,
      count(*) filter (where event = 'certificate_click') as certificates
    from public.note_events where created_at >= since group by 1
  )
  select jsonb_agg(jsonb_build_object('date', d.day::date, 'views', coalesce(c.views, 0),
    'downloads', coalesce(c.downloads, 0), 'applies', coalesce(c.applies, 0),
    'certificates', coalesce(c.certificates, 0)) order by d.day)
  into timeline from dates d left join counts c on c.day = d.day;

  select jsonb_agg(to_jsonb(top) order by top.count desc, top.title) into popular from (
    select id, title, slug::text, download_count as count from public.notes
    where download_count > 0 order by download_count desc, id limit 10
  ) top;
  select jsonb_agg(to_jsonb(top) order by top.count desc, top.title) into subjects from (
    select s.id, s.name || ' (' || s.code || ')' as title, count(*) as count
    from public.subjects s join public.note_events e on e.target_id = s.id
    where e.event = 'subject_view' and e.created_at >= since
    group by s.id order by count(*) desc, s.id limit 10
  ) top;
  select jsonb_agg(to_jsonb(top) order by top.count desc, top.title) into jobs from (
    select j.id, j.title, count(*) as count
    from public.jobs j join public.note_events e on e.target_id = j.id
    where e.event = 'job_apply_click' and e.created_at >= since
    group by j.id order by count(*) desc, j.id limit 10
  ) top;
  select jsonb_agg(to_jsonb(top) order by top.count desc, top.title) into certificates from (
    select c.id, c.title, count(*) as count
    from public.certificates c join public.note_events e on e.target_id = c.id
    where e.event = 'certificate_click' and e.created_at >= since
    group by c.id order by count(*) desc, c.id limit 10
  ) top;
  return jsonb_build_object('timeline', timeline, 'notes', coalesce(popular, '[]'), 'subjects', coalesce(subjects, '[]'),
    'jobs', coalesce(jobs, '[]'), 'certificates', coalesce(certificates, '[]'));
end;
$$;
revoke all on function public.cms_analytics() from public;
grant execute on function public.cms_analytics() to authenticated;

commit;
