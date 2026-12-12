# Uyarcha CMS and global search production repair

## Findings from production

The read-only inspection targeted project `wegmsnuotmcdgqudhpov`. Production has Articles, Jobs, Certificates, Profiles and the legacy `Image` bucket. It has the previously applied `cms_role()` profile repair and the existing administrator roles. The Supabase migration ledger is absent. The live hostname served the Jobs and Certificates listings and the admin sign-in page. It returned HTTP 404 for `/search`, so the frontend also needs the new Pages build.

| Failure | Observed response | Root cause and fix |
| --- | --- | --- |
| Dashboard | HTTP 404, `PGRST202`, `public.cms_dashboard` without parameters | The production catalog has no such function. The pending Notes reporting migration creates it. The repair preserves the zero-argument `jsonb` contract and counts current records for the caller’s CMS role. |
| Activity | HTTP 404, `PGRST205`, `public.admin_activity_logs` | The Notes schema and activity triggers are pending. The release adds the table with an actor foreign key, recent and actor indexes, validated metadata, and append-only client permissions. |
| Global search | HTTP 404, `PGRST202`, `public.global_search(p_limit, p_offset, p_query, p_suggestions, p_type)` | The search RPC is absent. The stored KTU recruitment job and Google’s Foundations of Cybersecurity certificate both exist. The published-content RPC matches both, supports all four categories, and returns exact category totals. |

The database also lacked the Notes views, public read RPCs, academic catalog, media registry, private PDF buckets, inbox and reporting endpoints. The production Edge Function list contained the contact endpoints. `cms-media` and `cms-analytics` need deployment with this release. The KTU academic hierarchy and resource categories are seeded. Notes search returns published resources as they are added. The existing image library reads `Image` and handles the optional lowercase `images` bucket when it is absent.

Legacy drift included Articles writes targeting absent `author` and `readTime` fields, a required Jobs application URL even though the form accepts a blank link, and a missing Certificate visibility field used by reporting. The compatibility migration adds the article byline and certificate visibility, and accepts null application URLs. Reading time is computed from article text. Existing certificates retain public visibility. Due scheduled articles qualify under the same publication rules across listing, search and view counting.

## Migration sequence and access changes

| Version | Purpose |
| --- | --- |
| `20261211235959` | Previously applied profile authorization repair. Preflight verifies the contract. |
| `20261212000000` | Notes, academic catalog, settings, audit and inbox tables, plus Storage buckets. |
| `20261212000001` | Notes workflows, views, media access, role management and audit triggers. |
| `20261212000002` | Dashboard counts, activity metrics and reporting functions. |
| `20261212000003` | Academic discovery and published Notes sitemap view. |
| `20261212000004` | Search RPC with partial matching, ranking and three search indexes. |
| `20261212000005` | Legacy schema compatibility, CMS content and Storage authorization, real dashboard counts and audit metadata. |

- Anonymous and ordinary signed-in users can read eligible public content. AAL2 Editors can manage content and drafts. Permanent removal of articles, jobs and certificates requires a Super Admin. The public article-view counter has a narrow write function for visible articles.
- Profiles retain self-read access and guarded role management. Users have no direct profile role writes. AAL1 sessions cannot use CMS statistics, Notes management or staff Storage access.
- Database triggers record create, update, publish, schedule, unpublish, archive and delete operations as part of the content transaction. Audit metadata contains field names and status transitions. Contact content and public counter updates stay out of the log. Editors and Super Admins can read logs. Contributors can read their own activity. Browser roles and the Edge service role have no direct audit writes.
- Notes PDFs and thumbnails stay in private buckets. Published assets can be signed through their existing public resource paths. Verified CMS Edge handlers own managed media writes. The existing `Image` URLs still serve public images and its uploads require CMS authorization. [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

## PowerShell preflight and preview

Run from the repository root with the existing Supabase CLI login. Use the inspected catalog and versioned names to determine the pending migrations. The production ledger predates CLI tracking, so the release executes the six pending files in one transaction. The bundle checks for the prior profile repair and refuses a partial or previously installed CMS baseline. Preserve the earlier historical files for fresh environments. Reconcile the historical ledger before using a bulk push against production. [Supabase migration history](https://supabase.com/docs/reference/cli/supabase-migration-list)

```powershell
$projectRef = 'wegmsnuotmcdgqudhpov'
$bundle = Join-Path ([IO.Path]::GetTempPath()) 'uyarcha-cms-20261212.sql'

Get-ChildItem -LiteralPath 'supabase/migrations' -Filter '*.sql' |
  Sort-Object Name | Select-Object -ExpandProperty Name
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file 'supabase/ops/inspect_cms_release.sql'
npx.cmd --yes supabase@3.6.0 functions list "--remote=$projectRef"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'supabase/ops/prepare-cms-release.ps1' -OutputPath $bundle
if ($LASTEXITCODE -ne 0) { throw 'CMS release bundle generation failed.' }
Get-FileHash -Algorithm SHA256 -LiteralPath $bundle
```

For a disposable preview restored to the inspected schema, set `UYARCHA_PREVIEW_PROJECT_REF` to the preview project’s reference. Run the bundle and regression there before releasing. For a blank preview use the [Notes setup sequence](notes-cms-setup.md) starting with the legacy Posts bootstrap.

```powershell
$previewRef = $env:UYARCHA_PREVIEW_PROJECT_REF
if (-not $previewRef -or $previewRef -eq $projectRef) { throw 'Use an isolated Supabase preview project.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$previewRef" --yes --file $bundle
if ($LASTEXITCODE -ne 0) { throw 'Preview migration failed.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$previewRef" --yes --file 'supabase/tests/cms_production_upgrade.sql'

npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run verify:adsense
```

`src/types/database.generated.ts` was generated using Supabase CLI 3.6.0 against the migrated production-shaped preview. The web app checks its queries and mutation payloads against that schema. To regenerate from a migrated preview, run `npx.cmd --yes supabase@3.6.0 gen types typescript "--remote=$previewRef" --schema public`, save the output to the type file, and format it.

## Production rollout after approval

The approved bundle was applied on 12 December 2026 with SHA-256 `08063AB5DAFE748A5C984A8945ED0071137CE75A361C4130D980F4E8D3490A36`. The release preserved all six Articles, ten Jobs, twelve Certificates and two Profiles. Postflight verified the existing administrator’s Super Admin role. Anonymous requests can search and read the public Notes view. Dashboard, audit log and profile requests from the public role each returned HTTP 401 with `42501`. The published Notes catalog starts with zero resources.

These are the commands used for the approved database step. On production the bundle guard detects the already installed objects. For subsequent verification, run the read-only commands. The notification in the bundle refreshes the PostgREST cache on commit. The two searches read the current public records. [PostgREST schema cache](https://supabase.com/kb/troubleshooting/refresh-postgrest-schema)

```powershell
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --yes --file $bundle
if ($LASTEXITCODE -ne 0) { throw 'Production migration failed. Inspect the transaction result before proceeding.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file 'supabase/ops/inspect_cms_release.sql'

$smoke = @'
select
  public.global_search('ktu', 'jobs') as ktu_jobs,
  public.global_search('foundations of cybersecurity', 'certificates') as cybersecurity_certificates;
'@
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only $smoke
```

Edge Function deployment and the Pages publish are the remaining release steps. The contact function’s email flow uses the existing provider and the new inbox records delivery status. Use the existing production secrets and origin settings. `cms-media` and `cms-analytics` authenticate users and require the database-backed MFA role inside their handlers. Use the existing contact endpoint and sender configuration.

```powershell
npx.cmd --yes supabase@3.6.0 functions deploy cms-media "--remote=$projectRef"
npx.cmd --yes supabase@3.6.0 functions deploy cms-analytics "--remote=$projectRef"
npx.cmd --yes supabase@3.6.0 functions deploy send-contact-email "--remote=$projectRef"
npx.cmd --yes supabase@3.6.0 functions list "--remote=$projectRef"
```

Publish the reviewed commit through the existing Cloudflare Pages `main` integration. Use `npm ci --include=dev && npm run build && npm run verify:adsense` and `dist` as before. Apply the [GA4 search privacy settings](global-search.md) before publishing. The signed-out checks cover the two named searches, `/notes/`, and the existing Jobs, Certificates, Contact, sitemap, `robots.txt` and `ads.txt` routes. In a separate browser session the account holder can verify `/admin/`, complete MFA, and check dashboard statistics and recent activity. The new audit feed starts with real changes made after installation. If the new Pages deployment regresses, roll back to the prior verified deployment and retain the additive database schema and role protections. [Cloudflare Pages rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/)

## Modified files and verification

- Database and release tooling live in `supabase/migrations/20261212000004_global_search.sql`, `supabase/migrations/20261212000005_cms_publication_and_audit.sql`, `supabase/ops/prepare-cms-release.ps1`, `supabase/ops/inspect_cms_release.sql`, `supabase/config.toml`, and `supabase/tests/cms_production_upgrade.sql`.
- CMS data and dashboard changes are in `src/lib/cmsApi.ts`, `src/lib/cmsQueryKeys.ts`, `src/pages/cms/CmsLayout.tsx`, `src/pages/cms/Reporting.tsx`, `src/pages/cms/Management.tsx`, `src/pages/cms/NoteEditor.tsx`, `src/pages/cms/NotesTable.tsx`, `src/pages/cms/MediaLibrary.tsx`, the three admin content hooks, `src/pages/Admin.tsx`, and `supabase/functions/cms-media/index.ts`.
- Database types and public queries are in `src/types/database.generated.ts`, `src/types/post.ts`, `src/lib/supabase.ts`, `src/lib/db.ts`, `src/lib/globalSearchApi.ts`, `src/entry-prerender.tsx`, `src/queries/`, and the article, job and certificate mutation modules.
- The SQL bundle was tested against the observed production column definitions, API grants and permissive legacy policies. The test compared preexisting records before and after applying the release. The upgrade regression covered MFA role gates, dashboard totals, Notes publication and media access, Articles, Jobs and Certificates writes, role-escalation denial, audit activity, and the two named searches. The full fresh migration sequence and standalone search, Notes and profile regressions were also tested.
- The local Pages preview exercised MFA sign-in, the mobile CMS menu, PDF upload and preview, publishing and unpublishing, database-backed dashboard and activity, and public search. The isolated Edge tests sent contact email only to the test handler.
- All 34 automated tests passed. TypeScript, the production build and AdSense verification passed. ESLint reported zero errors and nine existing Fast Refresh warnings.
- After the database release, a signed-out browser still reached production Jobs, Certificates and the admin sign-in page. Its `/search` route returned HTTP 404 from the previous Pages deployment. The production Supabase API returned both requested listings.
