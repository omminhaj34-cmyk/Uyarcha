# Optional metadata for Uyarcha Notes

For production with October ledger gaps, use the audited reconciliation and CLI rollout. [Production migration reconciliation](supabase-migration-reconciliation.md)

Open **Administration → Notes → Add note**. Enter a title, short description, rich text content, and a Google Drive file or folder link. Use **Save Draft** to keep the note private, **Preview** to review it, or **Publish** to make it public. With a future publication date, the note becomes public at the scheduled time. Set sharing to **Anyone with the link → Viewer** in Google Drive for public study material.

Use **Academic Information** to enter any applicable curriculum and resource type. **Add Subject** creates a subject for the selected university and assigns it to the selected semester when one is present. Select an existing subject in the same dialog to reuse it in another branch. The editor fills in its code and keeps the note content while the dialog is open. A note can appear in several curricula through its additional assignments.

The migration accepts missing academic and editorial metadata and retains the existing records, foreign keys, RLS policies, and MFA role checks. Editors and Super Admins can publish and manage curriculum. Contributors can continue to save and submit their own drafts. The database allocates a unique slug, and the public projection generates the SEO title, description, and canonical URL unless the editor provides overrides. Indexable notes appear in the live sitemap after publication. Published legacy records with an incomplete set of essentials stay visible. Supply the missing essentials when editing or publishing them again. [Migration SQL](../supabase/migrations/20261213000000_notes_optional_metadata.sql)

## Publication validation

The production schema check found the Drive Notes release (`20261212000006`). Its save RPC raised `Publishing requires distribution rights`, its list action required rights too, and its table constraint repeated the check. The schema also required a category and curriculum placement. The pending metadata and slug migrations replace those earlier rules. The new publication migration treats blank optional values as omissions before type conversion and validates the same four essential fields for saving, scheduled publication, and publishing from the Notes list. Distribution rights are stored only when an editor supplies them. [Older Drive Notes migration](../supabase/migrations/20261212000006_notes_drive_links.sql) · [Publication validation migration](../supabase/migrations/20261213000002_notes_publication_validation.sql)

## URL slugs

The older Drive Notes save RPC used `jsonb_populate_record` to convert the request into a `public.notes` row before validation. The editor sent `slug: ""` when the field was blank. PostgreSQL cast that value to `public.cms_slug` during conversion and raised `cms_slug_check`. The editor now omits a blank slug, and the save RPC validates slugs as text before the domain cast. [Older save RPC](../supabase/migrations/20261212000006_notes_drive_links.sql) · [Slug migration](../supabase/migrations/20261213000001_notes_slug_safety.sql)

Leave the URL slug blank on a new note to derive it from the title. The slug uses lowercase ASCII letters, numbers, and single hyphens. Accented and compatibility characters normalize when they have an ASCII equivalent. A title with no usable ASCII text, such as a Malayalam-only title, gets `note`. The database adds `-2`, `-3`, and subsequent suffixes when an automatic or custom slug is taken. Preview shows the proposed path, and the database allocates the final unique path when the note is saved. A blank slug on an existing note keeps its current URL. Published URLs stay fixed, including for notes that are unpublished and edited again.

## Changes and verification

| Area | Files |
| --- | --- |
| Admin editor and Notes list | `src/pages/cms/NoteEditor.tsx`, `src/pages/cms/AcademicPage.tsx`, `src/pages/cms/NotesTable.tsx`, `src/components/cms/AddNoteSubject.tsx`, `src/components/cms/CurriculumFields.tsx` |
| CMS API and generated schema | `src/lib/cmsApi.ts`, `src/lib/cmsQueryKeys.ts`, `src/lib/cmsSlug.ts`, `src/lib/validations/note.ts`, `src/types/database.generated.ts` |
| Public Notes and SEO | `src/pages/Notes.tsx`, `src/pages/NoteResource.tsx`, `src/components/StudyResources.tsx`, `src/components/Seo.tsx`, `src/lib/study.ts`, `src/lib/studyApi.ts`, `functions/_shared/notesPage.ts` |
| Database and regression tests | `supabase/migrations/20261213000000_notes_optional_metadata.sql`, `supabase/migrations/20261213000001_notes_slug_safety.sql`, `supabase/migrations/20261213000002_notes_publication_validation.sql`, `supabase/tests/notes_publication_validation.sql`, `supabase/tests/notes_slug_safety.sql`, `supabase/tests/notes_optional_metadata.sql`, `supabase/tests/notes_cms.sql`, `supabase/tests/notes_drive_links.sql`, `supabase/tests/cms_production_upgrade.sql`, `src/test/noteEditor.test.tsx`, `src/test/notes.test.ts`, `src/test/driveNotes.test.tsx` |
| Release tooling | `supabase/ops/inspect_notes_publication_release.sql`, `supabase/ops/prepare-notes-publication-release.ps1` |

TypeScript, all 56 Vitest tests, all eight SQL suites, the production build, and the AdSense check passed. ESLint reported nine existing Fast Refresh warnings and zero errors. The release bundle passed from all three supported schema versions and preserved legacy notes, curriculum assignments, media records, and RLS. The local browser test used fixture Drive links and covered creating, editing, previewing, publishing, scheduling, unpublishing, and republishing with only the four essential fields. A scheduled note entered the public listing, global search, and sitemap at its stored time. The regression tests also cover English and Malayalam slugs, their collision suffixes, and published URL stability.

## Verify locally

Run from the repository root in Windows PowerShell.

```powershell
npm.cmd ci --include=dev
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
npm.cmd run typecheck
if ($LASTEXITCODE -ne 0) { throw 'TypeScript checks failed.' }
npm.cmd run lint
if ($LASTEXITCODE -ne 0) { throw 'Lint failed.' }
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw 'Tests failed.' }
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Production build failed.' }
npm.cmd run verify:adsense
if ($LASTEXITCODE -ne 0) { throw 'AdSense and prerender checks failed.' }
```

## Inspect the Notes schema

This PowerShell preflight reads schema metadata and migration history. Use the same PowerShell session for the commands below. The October migrations are outside this targeted Notes bundle. [Prior rollout and migration history](notes-drive-release.md)

```powershell
$projectRef = 'wegmsnuotmcdgqudhpov'
$notesVersions = @('20261213000000', '20261213000001', '20261213000002')
$history = "select version, name from supabase_migrations.schema_migrations where version in ('20261212000006','20261213000000','20261213000001','20261213000002') order by version"

function Get-UyarchaNotesSchema([string] $ref) {
  $result = npx.cmd --yes supabase@3.6.0 db query "--remote=$ref" --read-only --output-format json --file 'supabase/ops/inspect_notes_publication_release.sql'
  if ($LASTEXITCODE -ne 0) { throw 'Read-only Notes schema inspection failed.' }
  ($result -join "`n" | ConvertFrom-Json).rows[0]
}

$productionState = Get-UyarchaNotesSchema $projectRef
$productionState | Format-List
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only $history
if ($LASTEXITCODE -ne 0) { throw 'Production migration history could not be read.' }
```

## Verify on an isolated Supabase project

Set `UYARCHA_PREVIEW_PROJECT_REF` to a disposable project. The bundle contains only the pending Notes migrations for that schema and applies them in one transaction. A blank project needs the Drive Notes baseline first. [CMS setup guide](notes-cms-setup.md)

```powershell
$previewRef = $env:UYARCHA_PREVIEW_PROJECT_REF
if (-not $previewRef -or $previewRef -eq $projectRef) { throw 'Set an isolated Supabase preview project reference.' }
$previewState = Get-UyarchaNotesSchema $previewRef
if (-not $previewState.installed_version) { throw 'Install the Drive Notes baseline in preview first.' }

if (-not $previewState.publication_validation_ready) {
  $previewBundle = Join-Path ([IO.Path]::GetTempPath()) "uyarcha-notes-preview-$PID.sql"
  powershell.exe -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File '.\supabase\ops\prepare-notes-publication-release.ps1' -InstalledVersion $previewState.installed_version -OutputPath $previewBundle
  if ($LASTEXITCODE -ne 0) { throw 'Preview bundle preparation failed.' }
  npx.cmd --yes supabase@3.6.0 db query "--remote=$previewRef" --yes --file $previewBundle
  if ($LASTEXITCODE -ne 0) { throw 'Preview Notes migration failed.' }
}
if (-not (Get-UyarchaNotesSchema $previewRef).publication_validation_ready) { throw 'Preview publication validation is incomplete.' }
Get-ChildItem -LiteralPath 'supabase/tests' -Filter '*.sql' | Sort-Object Name | ForEach-Object {
  npx.cmd --yes supabase@3.6.0 db query "--remote=$previewRef" --yes --file $_.FullName
  if ($LASTEXITCODE -ne 0) { throw "Preview SQL test failed for $($_.Name)." }
}
```

## Deploy after approval

On the production schema observed during this fix, the bundle includes `20261213000000`, `20261213000001`, and `20261213000002`. A schema that already has an earlier migration gets only the pending files. The bundle checks the expected starting version again inside the transaction.

```powershell
$productionState = Get-UyarchaNotesSchema $projectRef
if (-not $productionState.installed_version) { throw 'The production Drive Notes baseline is missing.' }
$pending = @($notesVersions | Where-Object { $_ -gt $productionState.installed_version })
if ($pending.Count -gt 0) {
  $productionBundle = Join-Path ([IO.Path]::GetTempPath()) "uyarcha-notes-production-$PID.sql"
  powershell.exe -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File '.\supabase\ops\prepare-notes-publication-release.ps1' -InstalledVersion $productionState.installed_version -OutputPath $productionBundle
  if ($LASTEXITCODE -ne 0) { throw 'Production bundle preparation failed.' }
  Get-FileHash -Algorithm SHA256 -LiteralPath $productionBundle

  npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --yes --file $productionBundle
  if ($LASTEXITCODE -ne 0) { throw 'Production Notes migration failed.' }
}
if (-not (Get-UyarchaNotesSchema $projectRef).publication_validation_ready) { throw 'Production publication validation is incomplete.' }

$ledger = npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --output-format json $history
if ($LASTEXITCODE -ne 0) { throw 'Production migration history could not be read.' }
$recorded = @(($ledger -join "`n" | ConvertFrom-Json).rows | ForEach-Object { $_.version })
$toRecord = @($notesVersions | Where-Object { $_ -notin $recorded })
if ($toRecord.Count -gt 0) {
  npx.cmd --yes supabase@3.6.0 migration repair "--remote=$projectRef" --yes --status applied @toRecord
  if ($LASTEXITCODE -ne 0) { throw 'Notes migration history recording failed.' }
}
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only $history
if ($LASTEXITCODE -ne 0) { throw 'Production migration history verification failed.' }
```

With the approved release committed on `main`, push it through the existing Git-connected Cloudflare Pages integration. Pages runs `npm ci --include=dev && npm run build && npm run verify:adsense` and serves `dist`.

```powershell
git status --short --branch
git push origin main
```

Verify `/notes/`, a published note with only essential content, a filtered curriculum, `/sitemap.xml`, and the admin Notes list after Pages finishes building. If an application rollback is needed, use the previous Pages deployment with the additive schema in place.
