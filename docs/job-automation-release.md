# Uyarcha job automation release plan

## Scope and approval

This release covers the existing Jobs and Internships CMS, the sibling Laya engine, public job detail pages and sitemap, and the manual dry-run workflow. The production project is `wegmsnuotmcdgqudhpov`; the tracked Git integration publishes `main` to Cloudflare Pages. The production database migration, engine provisioning, Git push, and production release require explicit approval. Scheduled execution remains disabled.

The read-only production ledger contained all 15 existing October and December migrations through `20261213000002`. The only local version absent was `20261214000000_job_automation.sql`. Supabase reported zero preview branches. Recheck the ledger immediately before deployment. Historical Notes migrations, Edge Functions, and Storage are outside this release.

## Execution order

1. Confirm the security and local verification gates in the [dependency security review](job-automation-security-review.md). Record the rollback deployment and a current recoverable backup under **Backup and recovery**.
2. Confirm the approved backend host and configure its HTTPS endpoint and secret store. Run the read-only Supabase preflight under **Production migration commands after approval**, provision the matching Vault key, and verify its presence. Confirm the engine health before release.
3. Prepare the reviewed branch and verify the hosted preview under **Release branch and Cloudflare preview after approval**. Use isolated preview bindings for authenticated or data-writing checks. The production migration and merge require all mandatory gates to pass.
4. Apply and verify the single migration, record its version, configure `VITE_LAYA_API_URL` for the Pages production build, then run the separate merge block. The Git integration deploys the merged commit.
5. Run the production smoke checks and use the captured deployment ID if the site needs to roll back. Leave Laya scheduling disabled. An MFA-authorized administrator must review and approve each AI-generated job before it can be published.

## Database audit

The migration retains the existing `public.jobs` table. It adds nullable source and verification fields, a private review table, and transaction-level duplicate checks. The public policy continues to require published status and now excludes expired and stale managed listings. Existing Editor and Super Admin policies keep their MFA gate. Editorial approval and publish are separate operations, and stale review versions fail before writes.

The release review found that the original verification RPC could accept an uncorroborated link result from an MFA editor. The engine now signs observations with HMAC-SHA256, and the database verifies the signature through a secret in Supabase Vault. Proofs bind the job, its current URL, link state, observed deadline, and timestamp. Expired and replayed proofs are rejected. The engine keeps its publishable API key and caller JWT. The signing key belongs in the backend secret store and Vault under the name `uyarcha-job-verifier`, with a different key per environment.

The DDL runs in one transaction with a five-second lock timeout. PostgreSQL builds the duplicate indexes while the migration holds a table lock. Apply during a quiet window and allow the transaction to abort if it cannot acquire the lock. Legacy rows stay in the table. Only authenticated MFA Editors and Super Admins can operate the review RPCs.

## Backup and recovery

Before a production window, record the last successful Cloudflare Pages deployment ID, the release commit, the reviewed SQL SHA-256, and the managed Supabase backup or PITR restore point. Check its UTC timestamp and retention in the Supabase dashboard. Use an off-repository encrypted destination for any independent logical backup. Connect with a PostgreSQL 17 client over TLS using a direct or session-pooler connection. Use an approved password file or managed client profile, and keep database credentials out of shell history.

```powershell
git rev-parse HEAD
Get-FileHash -Algorithm SHA256 -LiteralPath 'supabase/migrations/20261214000000_job_automation.sql'
npx.cmd --yes wrangler@4.172.1 pages deployment list --project-name uyarcha --environment production
if ($LASTEXITCODE -ne 0) { throw 'Record a successful rollback deployment from the Cloudflare Pages dashboard before proceeding.' }
```

Run this independently of the deployment commands with `PGSERVICE` configured for the approved production connection and `UYARCHA_BACKUP_DIR` set to an approved encrypted directory. Record the dump hash in the release record.

```powershell
if (-not $env:PGSERVICE -or -not $env:UYARCHA_BACKUP_DIR) { throw 'Configure the approved backup connection and destination.' }
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$dump = Join-Path $env:UYARCHA_BACKUP_DIR "uyarcha-pre-jobs-$stamp.dump"
pg_dump --format=custom --no-password --file $dump
if ($LASTEXITCODE -ne 0) { throw 'Database backup failed.' }
pg_restore --list $dump
if ($LASTEXITCODE -ne 0) { throw 'Backup archive could not be listed.' }
Get-FileHash -Algorithm SHA256 -LiteralPath $dump
```

Restore a backup to an isolated target before the production window. Verify the jobs row count and a stable sample, the public jobs RLS policy, MFA authorization functions, and the recorded migration history. The logical dump contains database rows, including Storage metadata, while Storage payloads require the existing independent backup process. A dashboard restore or destructive production SQL requires separate approval. [Supabase backup documentation](https://supabase.com/docs/guides/platform/backups)

If the web application regresses, roll back in Cloudflare Pages to the recorded successful production deployment. Stop the Laya process if needed, while keeping the database migration and editorial records in place. A failed migration transaction needs diagnosis and another preflight. For a database defect found after commit, restore the snapshot to a separate project and plan a forward repair based on the restored schema and any post-release edits. [Cloudflare Pages rollback documentation](https://developers.cloudflare.com/pages/configuration/rollbacks/)

## Production migration commands after approval

Run from the repository root using the reviewed release commit. Keep the previous baseline ledger intact. Use one named SQL file and verify its effects before recording one version. Supabase CLI's local query mode rejected the multi-statement SQL file during rehearsal, so the apply step uses PostgreSQL 17 `psql` with `ON_ERROR_STOP`. A blanket `db push` is outside this plan.

```powershell
$target = 'wegmsnuotmcdgqudhpov'
$version = '20261214000000'
$migration = 'supabase/migrations/20261214000000_job_automation.sql'
$inspection = 'supabase/ops/inspect_job_automation_release.sql'
$approvedHash = $env:UYARCHA_APPROVED_JOB_MIGRATION_SHA256
if (-not $approvedHash -or (Get-FileHash -Algorithm SHA256 -LiteralPath $migration).Hash -ne $approvedHash) {
    throw 'The migration hash must match the approved release record.'
}

$ledgerJson = npx.cmd --yes supabase@3.6.0 db query "--remote=$target" --read-only --output-format json "select version from supabase_migrations.schema_migrations order by version"
if ($LASTEXITCODE -ne 0) { throw 'Production migration ledger could not be read.' }
$remote = @(($ledgerJson -join "`n" | ConvertFrom-Json).rows | ForEach-Object { $_.version })
$local = @(Get-ChildItem -LiteralPath 'supabase/migrations' -Filter '*.sql' | ForEach-Object { $_.BaseName.Split('_')[0] })
$pending = @($local | Where-Object { $_ -notin $remote })
$remoteOnly = @($remote | Where-Object { $_ -notin $local })
if ($pending.Count -ne 1 -or $pending[0] -ne $version -or $remoteOnly.Count) {
    throw 'The target ledger differs from the reviewed one-file plan.'
}

npx.cmd --yes supabase@3.6.0 db query "--remote=$target" --read-only --file $inspection
if ($LASTEXITCODE -ne 0) { throw 'Production compatibility inspection failed.' }
```

Check `jobs_rls`, `cms_can_edit`, `pgcrypto`, and `vault_available` in the inspection. Confirm the existing public and authenticated policies and the approved, available backup. Provision the per-environment verifier in Supabase Vault and the engine's secret store using the same freshly generated 32-byte hex key. Verify `verifier_configured` with the inspection and keep plaintext out of command output, repositories, and frontend variables.

After reviewing that preflight under the approved production change window, apply and inspect the single file. The connection string below is pinned to the production project's direct hostname. Use the project-specific session pooler settings from the dashboard if your network lacks direct IPv6 reachability. Keep TLS hostname verification enabled and supply authentication through the approved password file.

```powershell
$productionConnection = "host=db.$target.supabase.co port=5432 dbname=postgres user=postgres sslmode=verify-full"
psql -X --no-password --dbname $productionConnection --set ON_ERROR_STOP=1 --file $migration
if ($LASTEXITCODE -ne 0) { throw 'The job automation migration failed. Verify the schema before attempting a retry.' }

npx.cmd --yes supabase@3.6.0 db query "--remote=$target" --read-only --file $inspection
if ($LASTEXITCODE -ne 0) { throw 'Post-migration inspection failed.' }
```

Confirm the review table, signed verification function, both duplicate indexes, and RLS are present. The ledger must still show the previous 15 versions. Record the new version only after the schema is verified.

```powershell
npx.cmd --yes supabase@3.6.0 migration repair "--remote=$target" --yes --status applied $version
if ($LASTEXITCODE -ne 0) { throw 'Schema is applied but ledger repair failed. Recheck the ledger before retrying repair.' }
npx.cmd --yes supabase@3.6.0 migration list "--remote=$target"
if ($LASTEXITCODE -ne 0) { throw 'Final migration ledger verification failed.' }
```

If the schema succeeds and ledger recording fails, compare the inspection to the expected state and repair only that version. Replaying the SQL would collide with the existing review objects. [Supabase migration tracking and repair](https://supabase.com/docs/guides/deployment/database-migrations)

## Release branch and Cloudflare preview after approval

Use the reviewed file list to build the release branch. Leave unrelated working-tree files unstaged. If the index already contains changes, stop and review them before making the release commit.

```powershell
$releasePaths = @(
    '.env.example'
    '.github/workflows/job-automation.yml'
    'README.md'
    'docs/job-automation-release.md'
    'docs/job-automation-security-review.md'
    'docs/job-automation-staging-report.md'
    'docs/job-automation.md'
    'functions/_shared/jobPages.ts'
    'functions/_shared/notesPage.ts'
    'functions/_shared/pages.ts'
    'functions/jobs-sitemap.xml.ts'
    'functions/jobs/[jobId].ts'
    'bun.lock'
    'package-lock.json'
    'package.json'
    'public/_routes.json'
    'public/robots.txt'
    'scripts/verify-adsense.ts'
    'src/SiteRoutes.tsx'
    'src/App.tsx'
    'src/components/AdminJobsSection.tsx'
    'src/components/CookieConsent.tsx'
    'src/components/Footer.tsx'
    'src/components/JobAutomationPanel.tsx'
    'src/components/JobCard.tsx'
    'src/components/JobFormModal.tsx'
    'src/components/ProtectedRoute.tsx'
    'src/entry-prerender.tsx'
    'src/hooks/useJobs.ts'
    'src/lib/jobAutomation.ts'
    'src/lib/jobPages.ts'
    'src/lib/seo.ts'
    'src/lib/validations/note.ts'
    'src/lib/validations/post.ts'
    'src/pages/Admin.tsx'
    'src/pages/CareerResources.tsx'
    'src/pages/JobDetails.tsx'
    'src/pages/Jobs.tsx'
    'src/pages/SitePolicy.tsx'
    'src/pages/cms/AcademicPage.tsx'
    'src/queries/jobs.ts'
    'src/test/adminAuth.test.tsx'
    'src/test/contentValidation.test.ts'
    'src/test/globalSearch.test.tsx'
    'src/test/jobPages.test.ts'
    'src/test/noteEditor.test.tsx'
    'src/types/database.generated.ts'
    'src/types/job.ts'
    'supabase/migrations/20261214000000_job_automation.sql'
    'supabase/ops/inspect_job_automation_release.sql'
    'supabase/tests/job_automation.sql'
    'tsconfig.app.json'
    'vite.config.ts'
)
if (@(git diff --cached --name-only).Count -ne 0) { throw 'Review the existing staged changes before preparing a release commit.' }
git switch -c release/uyarcha-job-automation
if ($LASTEXITCODE -ne 0) { throw 'Could not create the release branch.' }
git --literal-pathspecs add -- @releasePaths
if ($LASTEXITCODE -ne 0) { throw 'Could not stage the reviewed release paths.' }
git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw 'Review the staged diff.' }
git diff --cached --name-status
git commit -m "Release Uyarcha Laya job automation"
if ($LASTEXITCODE -ne 0) { throw 'Could not commit the release.' }
```

From the reviewed release branch after approval, the Git-integrated release uses:

```powershell
npm.cmd ci --include=dev
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
npm.cmd run typecheck
if ($LASTEXITCODE -ne 0) { throw 'Type check failed.' }
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw 'Frontend tests failed.' }
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Production build failed.' }
npm.cmd run verify:adsense
if ($LASTEXITCODE -ne 0) { throw 'AdSense HTML verification failed.' }
$workerOut = Join-Path ([IO.Path]::GetTempPath()) ('uyarcha-worker-' + [guid]::NewGuid().ToString('N'))
npx.cmd --yes wrangler@4.172.1 pages functions build functions --outdir $workerOut --build-output-directory dist
if ($LASTEXITCODE -ne 0) { throw 'Cloudflare Pages Functions failed to compile.' }

git diff --check
if ($LASTEXITCODE -ne 0) { throw 'Review the working-tree diff.' }
git diff --name-status origin/main...HEAD
git push --set-upstream origin HEAD:refs/heads/release/uyarcha-job-automation
if ($LASTEXITCODE -ne 0) { throw 'Could not push the reviewed preview branch.' }
gh pr create --base main --head release/uyarcha-job-automation --title "Release Uyarcha job automation"
if ($LASTEXITCODE -ne 0) { throw 'Could not open the release PR.' }
gh pr checks release/uyarcha-job-automation --watch
if ($LASTEXITCODE -ne 0) { throw 'Review the PR checks and preview before continuing.' }
```

## Engine and production Cloudflare deployment after approval

Provision the reviewed sibling engine on the designated backend host with the production Supabase URL, a publishable key, the matching `UYARCHA_JOB_VERIFY_KEY`, and `UYARCHA_ORIGINS=https://uyarcha.tech`. Run the service through the host's process supervisor behind its TLS reverse proxy. From the engine root on Windows, use the cached model and the following startup command.

```powershell
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Engine dependency installation failed.' }
$env:HF_HUB_OFFLINE = '1'
$env:TRANSFORMERS_OFFLINE = '1'
& .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --workers 1
```

In a separate release shell, set `UYARCHA_PRODUCTION_LAYA_URL` to the approved HTTPS endpoint and verify it before setting the production Pages build variable `VITE_LAYA_API_URL` to the same URL.

```powershell
if ($env:UYARCHA_PRODUCTION_LAYA_URL -notmatch '^https://[^/]+') { throw 'Set the approved HTTPS engine endpoint.' }
$engineHealth = Invoke-RestMethod ($env:UYARCHA_PRODUCTION_LAYA_URL.TrimEnd('/') + '/')
if ($engineHealth.status -ne 'online' -or $engineHealth.service -ne 'Uyarcha AI Engine') { throw 'Engine health check failed.' }
```

After preview verification, backup, migration, ledger verification and engine provisioning, merge the reviewed commit. Merging to `main` starts the existing Cloudflare Pages build.

```powershell
$releaseHead = git rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or -not $releaseHead) { throw 'Could not identify the reviewed release commit.' }
gh pr merge release/uyarcha-job-automation --merge --match-head-commit $releaseHead
if ($LASTEXITCODE -ne 0) { throw 'Production merge failed.' }
npx.cmd --yes wrangler@4.172.1 pages deployment list --project-name uyarcha --environment production
```

After the Pages build reports success, check the public endpoints.

```powershell
foreach ($path in '/jobs/', '/jobs-sitemap.xml', '/robots.txt', '/ads.txt', '/admin/login') {
    curl.exe --fail --location --silent --show-error --output NUL "https://uyarcha.tech$path"
    if ($LASTEXITCODE -ne 0) { throw "Production smoke check failed for $path." }
}
```

Open an existing job detail signed out, verify its canonical URL and sitemap entry, and complete the approved admin MFA smoke test. Confirm engine reachability and that an existing draft is hidden from anonymous reads. A publication smoke test requires a separately approved real listing. Check the publisher account and Google Rich Results Test for production eligibility. [Cloudflare Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) · [Google JobPosting guidance](https://developers.google.com/search/docs/appearance/structured-data/job-posting) · [Google Publisher Policies](https://support.google.com/publisherpolicies/answer/10502938)
