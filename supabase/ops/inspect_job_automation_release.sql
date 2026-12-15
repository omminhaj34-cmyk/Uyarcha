-- Read-only release evidence. Returns presence and policy metadata, never Vault values.
select jsonb_build_object(
  'ledger', (select jsonb_agg(version order by version) from supabase_migrations.schema_migrations),
  'jobs_rls', (select relrowsecurity from pg_class where oid = 'public.jobs'::regclass),
  'review_table', to_regclass('public.job_automation_reviews') is not null,
  'cms_can_edit', to_regprocedure('public.cms_can_edit()') is not null,
  'signed_verification', to_regprocedure('public.cms_record_job_verification(uuid,text,text,bigint,text,date)') is not null,
  'pgcrypto', to_regprocedure('extensions.hmac(bytea,bytea,text)') is not null,
  'vault_available', to_regclass('vault.decrypted_secrets') is not null,
  'verifier_configured', exists (select 1 from vault.secrets where name = 'uyarcha-job-verifier'),
  'jobs_policies', (select jsonb_agg(jsonb_build_object('name', policyname, 'roles', roles,
    'command', cmd, 'using', qual, 'check', with_check) order by policyname)
    from pg_policies where schemaname = 'public' and tablename = 'jobs'),
  'managed_job_indexes', (select jsonb_agg(indexname order by indexname)
    from pg_indexes where schemaname = 'public' and tablename = 'jobs'
      and indexname like 'jobs_automation_%')
) as release;
