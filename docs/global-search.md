# Uyarcha global search

The navbar and `/search?q=cybersecurity&type=all` use the same Supabase RPC. The RPC returns ranked results and counts by category. Autocomplete starts after two characters and a 300 ms pause. The results page shows 12 records per page.

## Sources and visibility

| Category | Search fields | Public destination |
| --- | --- | --- |
| Articles | Title, excerpt, SEO description, category and tags in `posts`. Results require published status, a due publish date and a usable slug. Deleted records are excluded. | `/article/<slug>/` |
| Jobs | Title, company, role, description, location, employment type and work arrangement in `jobs`. Skills can match text in role or description. The production schema has no separate skills field. Results require published status and exclude future publish dates. | The matching card on `/jobs/` |
| Certificates | Title, issuer, description and free or paid pricing in `certificates`. The production schema has no certificate category. All production rows are currently public. Where the historical `is_public` field exists, search excludes rows marked private. | The matching card on `/certificates/` |
| Notes | Title, description, subject, code, module, semester, branch and university from the published `public_notes` view and its curriculum relationships. Course, scheme, resource category and tags also contribute. | `/notes/resource/<slug>/` |

The [global search migration](../supabase/migrations/20261212000004_global_search.sql) uses case-insensitive partial matching, full-text relevance ranking and three `pg_trgm` indexes. The RPC executes as the caller. Its Notes helper reads the published view and placement metadata for those published records. The coordinated production release installed `public_notes` and the search RPC. Search picks up Notes as they are published. [PostgreSQL trigram indexes](https://www.postgresql.org/docs/current/pgtrgm.html)

## Supabase release

Use the [CMS and global search production repair](cms-production-repair.md) for the coordinated production deployment. That release installs Notes, search and the CMS security policies together. The commands below document the search-only migration for a compatible isolated environment.

Run from the repository root with the Supabase CLI signed in. Set `UYARCHA_PREVIEW_PROJECT_REF` to the isolated project's reference and configure Vite and Cloudflare Pages with that project's public URL and anon or publishable key. The read-only PowerShell preflight checks whether the search function, Notes view and migration ledger exist. [Supabase CLI database queries](https://supabase.com/docs/reference/cli/supabase-db-query)

```powershell
$projectRef = $env:UYARCHA_PREVIEW_PROJECT_REF
if (-not $projectRef -or $projectRef -eq 'wegmsnuotmcdgqudhpov') { throw 'Use the isolated preview project.' }
$inspect = @'
select
  to_regprocedure('public.global_search(text,text,integer,integer,boolean)') as search_function,
  to_regclass('public.public_notes') as notes_view,
  to_regclass('supabase_migrations.schema_migrations') as migration_history;
'@
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only $inspect
```

Run the search migration in preview once the legacy content tables meet the documented contract and the preflight shows the function is pending. Use the [Notes rollout guide](notes-cms-setup.md) to install the corresponding Notes schema.

```powershell
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --yes --file 'supabase/migrations/20261212000004_global_search.sql'
if ($LASTEXITCODE -ne 0) { throw 'Global search migration failed. Check the database before continuing.' }

$verify = @'
select
  has_function_privilege('anon', 'public.global_search(text,text,integer,integer,boolean)', 'EXECUTE') as anon_search,
  has_function_privilege('authenticated', 'public.global_search(text,text,integer,integer,boolean)', 'EXECUTE') as authenticated_search,
  to_regclass('public.posts_global_search_idx') is not null as article_index,
  to_regclass('public.jobs_global_search_idx') is not null as job_index,
  to_regclass('public.certificates_global_search_idx') is not null as certificate_index,
  public.global_search('security', 'all', 1, 0, false)->'counts' as sample_counts;
'@
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only $verify
```

## Analytics and Cloudflare Pages

Global search uses the existing GA4 tag after analytics consent. Events are `global_search`, `global_search_category` and `global_search_result_click`. Their parameters describe the selected category, interaction source, result type or position. The application sends page paths without URL query values and omits the typed search text from all three events.

Before releasing the frontend, open **GA4 Admin → Data streams → Uyarcha web stream → Enhanced measurement settings** and turn off **Site search**. GA4 can otherwise read the `q` parameter directly. In the same stream, enable **Redact data → URL query parameters** and add `q`. Leave the other Enhanced Measurement settings in place. Use DebugView with a synthetic search query and confirm that the three events contain category and interaction metadata and that the query text is absent. [GA4 Enhanced Measurement](https://support.google.com/analytics/answer/9216061) · [GA4 data redaction](https://support.google.com/analytics/answer/13544947)

Use the existing Git-connected Cloudflare Pages build with `dist` as the output directory. After the database and GA4 checks, release the reviewed frontend through that pipeline. The prerendered search route sets a robots `noindex` meta tag. Pages also serves `X-Robots-Tag: noindex, follow` and `Referrer-Policy: no-referrer` for search URLs. Search has an ad-free template and is excluded from the sitemap. [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Pages response headers](https://developers.cloudflare.com/pages/configuration/headers/)

```powershell
npm.cmd ci --include=dev
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run verify:adsense

# Use preview Supabase values when building and running a local Pages preview.
npx.cmd wrangler pages dev dist --env-file .env.preview
```

After the Pages release, open a direct `/search?q=cybersecurity&type=all` URL in a signed-out browser, check the response headers, and follow a result from each populated category. Check an empty query and switch tabs on a phone-width viewport. If the frontend needs to be rolled back, roll back the Pages deployment. The additive database functions and indexes can stay in place.

## Verification

- [`global_search.sql`](../supabase/tests/global_search.sql) verifies combined and per-category results, field matching, pagination, duplicate placements and exclusion of unpublished or private records. Run it on a disposable database with the Notes and search migrations applied. Its synthetic data is rolled back.
- [`globalSearch.test.tsx`](../src/test/globalSearch.test.tsx) covers URL state, result destinations, highlighting, deduplication, debouncing, cancellation, keyboard navigation, recovery and privacy-safe event payloads.
- The local Cloudflare Pages preview exercised the actual search SQL through a temporary database with synthetic content. Browser checks covered all categories, result destinations, desktop, tablet and mobile widths, pagination, the navbar and direct search URLs.

## Modified files

| Area | Files |
| --- | --- |
| Search interface and routing | `src/components/GlobalSearchBox.tsx`, `src/components/Navbar.tsx`, `src/components/Footer.tsx`, `src/pages/SearchPage.tsx`, `src/SiteRoutes.tsx` |
| Queries and routing helpers | `src/lib/globalSearch.ts`, `src/lib/globalSearchApi.ts` |
| Result links to existing cards | `src/components/JobCard.tsx`, `src/components/CertificateCard.tsx`, `src/pages/Jobs.tsx`, `src/pages/Certificates.tsx`, `src/hooks/useJobs.ts`, `src/hooks/useCertificates.ts`, `src/hooks/useSearchResultAnchor.ts` |
| Analytics, indexing and build | `index.html`, `src/lib/analytics.ts`, `src/lib/portalAnalytics.ts`, `src/components/PortalTracking.tsx`, `src/lib/seo.ts`, `public/_headers`, `scripts/prerender.ts`, `scripts/verify-adsense.ts` |
| Database and regression tests | `supabase/migrations/20261212000004_global_search.sql`, `supabase/tests/global_search.sql`, `src/test/globalSearch.test.tsx` |
| Deployment instructions | `README.md`, `docs/global-search.md` |
