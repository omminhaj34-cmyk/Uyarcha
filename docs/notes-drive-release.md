# Drive links for Uyarcha Notes

This page records the original Drive rollout. The current editor and release commands are in the optional metadata guide. [Optional metadata for Uyarcha Notes](notes-optional-metadata-release.md)

## Editorial and public workflow

Create a resource in **Administration → Notes → Add note**. Choose its university, scheme, course, branch, semester and subject. The selected subject supplies its code. Choose a module and resource type, then enter the title, description and Google Drive URL. The editor supports Notes, Previous Year Question Papers, Syllabus, Textbooks, Important Questions and Revision Notes. Existing custom categories remain available.

The browser and PostgreSQL validate approved HTTPS Drive file and folder links and Docs, Sheets and Slides links. A canonical URL retains the resource ID and any Google resource key used for link access. A database index prevents duplicate resources even when the same ID is submitted through a different link or by concurrent editors. Use the existing curriculum assignments to list a resource in more than one place. Set sharing to **Anyone with the link → Viewer** in Drive and check access while signed out of Google before publishing. Unpublishing hides the resource from Uyarcha. To revoke access to a previously shared link, change its sharing in Drive. [Google Drive sharing](https://support.google.com/drive/answer/7166529) · [Drive resource keys](https://developers.google.com/workspace/drive/api/guides/resource-keys)

The public catalog uses existing academic routes and the new `study_resource_page` RPC for filtered, paginated resource cards. Academic and module filters, resource type, and the debounced query stay in the URL. The existing Notes detail and global search routes still use the published projection. **View Notes** opens Drive in a new tab. Public Notes pages avoid per-card asset requests. TanStack Query caches public data briefly and shares concurrent requests. Admin Notes requests use no persistent cache and clear inactive private queries.

The Cloudflare Pages Functions serve crawlable metadata and preserve the existing sitemap and robots configuration. Legacy PDF, download and thumbnail URLs return HTTP 404. The migration preserves existing resource rows, file references, counters, and Storage buckets. A legacy published resource keeps its Uyarcha listing and metadata and shows a status message until an editor adds its Drive link. Articles, certificates and company logos still use the existing image media workflow.

## Database changes and migration history

[Migration 20261212000006](../supabase/migrations/20261212000006_notes_drive_links.sql) adds `notes.external_url`, the unique Drive resource index, a published-list ordering index, and Textbooks. It keeps the existing Notes save and publication RPC signatures, RLS, audit triggers, and MFA role gates. Draft links stay behind the CMS. Public querying uses published notes and supports all of their curriculum assignments. The legacy public signing RPC remains defined and client execution is revoked.

The read-only production inspection found seven previously executed CMS versions from `20261211235959` through `20261212000005`, no Supabase CLI migration ledger, and zero Notes rows and Notes Storage objects. It also found no legacy Categories or Post Tags tables. With approval, the seven verified versions from the [profile repair](admin-authentication-repair.md) and [CMS release](cms-production-repair.md) were recorded, then the Drive SQL was applied and recorded as `20261212000006` on December 12, 2026. The three historical versions from October remain outside this reconciliation. A bulk `db push` would include older migrations that differ from the deployed baseline. [Supabase migration repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

## PowerShell preflight and release

Run from the repository root with Supabase CLI access. Read the baseline and review the pending migration before requesting approval for production history and schema changes.

```powershell
$projectRef = 'wegmsnuotmcdgqudhpov'
$migrationFile = 'supabase/migrations/20261212000006_notes_drive_links.sql'
$verifiedVersions = @('20261211235959', '20261212000000', '20261212000001', '20261212000002', '20261212000003', '20261212000004', '20261212000005')
$readVersions = 'select version, name from supabase_migrations.schema_migrations order by version'

Get-ChildItem -LiteralPath 'supabase/migrations' -Filter '*.sql' | Sort-Object Name | Select-Object -ExpandProperty Name
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file 'supabase/ops/inspect_notes_drive_release.sql'
Get-FileHash -Algorithm SHA256 -LiteralPath $migrationFile
```

Use a disposable database with the prior CMS release installed to preview the migration and regression. On a blank preview, follow the baseline steps in the [CMS setup guide](notes-cms-setup.md).

```powershell
$previewRef = $env:UYARCHA_PREVIEW_PROJECT_REF
if (-not $previewRef -or $previewRef -eq $projectRef) { throw 'Use an isolated Supabase preview project.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$previewRef" --yes --file $migrationFile
if ($LASTEXITCODE -ne 0) { throw 'Drive migration failed in preview.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$previewRef" --yes --file 'supabase/tests/notes_drive_links.sql'
```

The sequence below records the approved production rollout. On the migrated project, use the read-only queries to confirm the current state. The SQL requests a PostgREST schema refresh when the transaction commits.

```powershell
npx.cmd --yes supabase@3.6.0 migration repair "--remote=$projectRef" --yes --status applied @verifiedVersions
if ($LASTEXITCODE -ne 0) { throw 'Migration history repair failed.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only $readVersions
if ($LASTEXITCODE -ne 0) { throw 'Migration history verification failed.' }

npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --yes --file $migrationFile
if ($LASTEXITCODE -ne 0) { throw 'Drive migration failed.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file 'supabase/ops/inspect_notes_drive_release.sql'
if ($LASTEXITCODE -ne 0) { throw 'Drive migration verification failed.' }
npx.cmd --yes supabase@3.6.0 migration repair "--remote=$projectRef" --yes --status applied 20261212000006
if ($LASTEXITCODE -ne 0) { throw 'Drive migration history recording failed.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only $readVersions
```

Before production publishing, complete the remaining [CMS release steps](cms-production-repair.md). Deploy the updated image media handler in the same release. Once the reviewed branch is committed and ready for release, push it for the existing Cloudflare Pages preview and merge it into `main` to trigger the production build. Use the existing `npm ci --include=dev && npm run build && npm run verify:adsense` build command, `dist` output, and public Supabase bindings. A signed-out check should exercise `/notes/`, a published resource, category and module filters, a global Notes search, the other public listings, and the contact page.

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run verify:adsense
npx.cmd --yes supabase@3.6.0 functions deploy cms-media "--remote=$projectRef"
git push origin feature/notes-admin-cms
```

The existing GA4 tag records `note_view` and `note_drive_click` after analytics consent. Custom events use resource type and placement metadata. The Drive link and resource key stay out of the custom payload. In the web stream, keep Enhanced Measurement **Site search** off and add `resourcekey` to the URL query redaction list alongside `q` and `search`. This also redacts the key from automatically collected outbound link URLs. [GA4 data redaction](https://support.google.com/analytics/answer/13544947) · [Global search privacy settings](global-search.md)

## File inventory and tests

| Area | Files |
| --- | --- |
| Migration and generated types | `supabase/migrations/20261212000006_notes_drive_links.sql`, `supabase/ops/inspect_notes_drive_release.sql`, `src/types/database.generated.ts` |
| Notes and search integration | `src/lib/driveLink.ts`, `src/lib/study.ts`, `src/lib/studyApi.ts`, `src/lib/portalAnalytics.ts`, `src/lib/seo.ts`, `src/components/Seo.tsx`, `src/components/StudyResources.tsx`, `src/pages/Notes.tsx`, `src/pages/NoteResource.tsx` |
| CMS workflow | `src/lib/cmsApi.ts`, `src/lib/cmsQueryKeys.ts`, `src/pages/cms/NoteEditor.tsx`, `src/pages/cms/NotesTable.tsx`, `src/pages/cms/AcademicPage.tsx`, `src/pages/cms/CmsLayout.tsx`, `src/pages/cms/Management.tsx`, `src/pages/cms/Reporting.tsx`, `src/components/cms/CurriculumFields.tsx` |
| Media and rendered pages | `src/pages/cms/MediaLibrary.tsx`, `src/components/cms/MediaControls.tsx`, `src/lib/publishService.ts`, `supabase/functions/cms-media/index.ts`, `supabase/functions/_shared/mediaValidation.ts`, `functions/_shared/notesPage.ts`, `functions/_shared/pages.ts` |
| Tests and documentation | `src/test/notes.test.ts`, `src/test/driveNotes.test.tsx`, `supabase/tests/notes_drive_links.sql`, `supabase/tests/notes_cms.sql`, `supabase/tests/cms_production_upgrade.sql`, `supabase/tests/global_search.sql`, `README.md`, `docs/notes-drive-release.md`, `docs/notes-cms-setup.md` |

TypeScript, all 38 Vitest tests, the production build and the AdSense checks passed. ESLint reported nine existing Fast Refresh warnings and zero errors. Five SQL regression suites passed on a fresh schema. A separate production-shaped upgrade preserved a seeded legacy note, its counters and curriculum assignments, its media record, and its Storage objects. Local Cloudflare Pages browser checks covered the mobile catalog, pagination, debounced search, filtering, and the authenticated save, publish, global search, and unpublish flow. The media Edge Function checks verified image uploads and rejection of new PDF uploads.

After the production database rollout, the published Notes projection and paginated Textbooks query returned HTTP 200. Anonymous requests for the base Notes table and retired PDF signing route were denied. No sample resource was inserted in production.
