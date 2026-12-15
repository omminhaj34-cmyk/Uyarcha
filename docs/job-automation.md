# Uyarcha job automation and release notes

## Integration

The existing Jobs and Internships CMS routes retain their manual job form and permissions. The Laya integration adds a collection panel and a review queue on those routes. Import writes go to the existing `public.jobs` table using the caller's MFA-backed CMS session.

1. Start the sibling `ai-engine` project following its [PowerShell setup](../../ai-engine/README.md). Use the same staging Supabase project in both environment files.
2. Review and apply the [job automation migration](../supabase/migrations/20261214000000_job_automation.sql) in staging. Run the [SQL review checks](../supabase/tests/job_automation.sql) on a disposable database.
3. Configure the same per-environment signing key in the engine as `UYARCHA_JOB_VERIFY_KEY` and Supabase Vault as `uyarcha-job-verifier`. Sign in with an MFA-verified CMS Editor or Super Admin account. Open Jobs or Internships and select **Collect jobs**, then **Run AI analysis and save drafts**. Read the run summary and provider failures. Collection continues when one configured board fails.
4. Use **View pending review** and **Review job details**. Open the employer source, review the classification flags, correct any provisional values, and edit the description. Select **Save Draft**. Use **Check application link** and confirm the source before approving.
5. Select **Approve job** or **Reject job**. Select **Publish approved job** only after the source and the edited copy have been reviewed. The dashboard requires a successful link check from the preceding 24 hours for approval and publishing.

Existing editor roles continue to manage jobs and internships. Super Admin remains the role required for deletion. Direct attempts to publish pending or changed automated drafts fail in the database.

## Database changes

The migration adds optional public metadata for the employer link, application deadline, last verification time, and authorized Google Jobs fields. It adds Contract to the existing employment constraint. The separate review table holds source provider, board, external ID, review status, link verification state, and Laya output. Only MFA-verified Editors and Super Admins can read it. The review and verification RPCs enforce these same roles, and row-level security remains enabled on jobs and the review table.

A transaction-level advisory lock serializes imports and direct CMS identity changes. The draft RPC checks normalized URLs, normalized employer and title, and the provider's source identifier against draft and published rows. The database also enforces uniqueness of provider, board, and external ID in the review table. Existing duplicate manual rows can remain. Edits to managed listings require a fresh approval and cannot silently replace the employer source. Link checks require the engine's signed result, verified using the matching Vault key, and the editor's authorized Supabase session. Editors attest the source and public copy during approval.

Anonymous readers receive only active published jobs. Known deadlines end at midnight in India. A confirmed closed or invalid provider link returns the job to draft. A transient request failure preserves the previous public verification date, and automated jobs drop out of public results and the sitemap after seven days without a successful check. Editors can reopen the review controls to recheck them.

## Public pages and search

- Job cards link to canonical `/jobs/<uuid>/` pages. The existing direct application link and search result anchors remain available.
- Cloudflare Pages Functions read active vacancies through the public Supabase binding at request time. Detail pages include a unique title, description, canonical URL, Open Graph metadata, and crawler-visible text. Unavailable jobs return 404, with 503 reserved for read failures.
- `robots.txt` lists the live jobs sitemap alongside the existing site sitemap. The database policy excludes expired and stale automated listings from its anonymous results.
- Google Jobs structured data requires explicit editor confirmation of employer authorization, a verified original posting date, a complete edited description, and a verified city or India-wide remote eligibility. The markup uses the same details shown on the page. An employer-confirmed deadline is included where available. [Google Search Central JobPosting documentation](https://developers.google.com/search/docs/appearance/structured-data/job-posting)

## AdSense readiness audit

| Area | Findings and changes |
| --- | --- |
| Original content | The portal already has a technology blog. The jobs page previously showed example vacancies on an empty database, which could be mistaken for real openings. It now uses a genuine empty state. The Career Resources hub includes original exercises on resumes, placements, and AI portfolios. To expand it, use the existing Articles CMS and tag reviewed career articles with `career`. |
| Listings and links | New job pages show source and verification information where available. The engine checks official URLs, deadlines, duplicate listings, and possible recruitment fees. Editors supply missing details from the source. Existing manually published vacancies still need a listing-by-listing review. |
| Navigation and mobile | The existing layout and navigation remain in use. The footer now exposes Careers, Terms, Disclaimer, and Editorial Policy beside the existing About, Contact, and Privacy Policy pages. The new public pages use responsive versions of the site's existing components. Public-device testing is part of staging verification. |
| Advertising and consent | The existing publisher record and verification setup remain. Job detail pages, jobs and internships, admin and login pages, errors, and the policy pages are omitted from AdSense loading in their generated HTML. The site already exposes cookie choices and describes Google's advertising consent message. Verify the Google-certified CMP and Auto ads settings in the publisher account before enabling personalized ads in the EEA, the UK, or Switzerland. |
| Performance | Job pages use request-time reads and a single listing per page. Run the existing build and AdSense verification scripts, then check public preview performance and mobile layout with representative pages. |

Google's publisher policies address replicated or low-value content and advertising placement. Its consent documentation covers publisher CMP requirements. The publisher account and its review decision are outside this code audit. [Google Publisher Policies](https://support.google.com/publisherpolicies/answer/10502938) · [Google consent requirements](https://support.google.com/adsense/answer/13554116)

## Dry-run workflow

The GitHub Actions workflow is manual and runs on a Windows self-hosted runner labelled `uyarcha-laya`. Configure `LAYA_ENGINE_DIR` as a repository variable pointing to the provisioned sibling project with its virtual environment and cached model. Use a trusted runner with outbound access for the selected public employer feeds. The default mode uses fixtures. Selecting **feeds** uses the configured public boards. The workflow uploads a JSON summary and has no database credentials, writes, or schedule.

## Verification results

- The live GitLab Greenhouse dry run returned 15 India-relevant postings. Ten were shortlisted and prepared, and all ten were flagged for editorial review. The fixture dry run prepared three drafts and flagged two.
- All 15 Python tests passed, including a run with the cached Laya model. The checkpoint selected the expected category for two of three illustrative samples. The final classifier mapped all three correctly using title and source evidence. The checkpoint emitted its calibration warning.
- Isolated PostgreSQL checks exercised CMS permissions, draft privacy, duplicate rejection, editorial approval, publication, and closed or expired vacancy visibility. The tests used the existing authorization functions and jobs policies with disposable Auth records.
- The frontend type check and 61 tests passed. The production build prerendered 19 routes, and the AdSense verifier checked 21 generated public HTML files. The build reported large bundles and an outdated Browserslist dataset.
- The 390 px mobile check found that long role labels overflowed on Jobs and Internships. The labels now wrap within their cards, and both pages passed the recheck without horizontal scrolling.
- The deployed Home, Jobs, Internship, About, Contact, and Privacy pages returned HTTP 200. The proposed career and policy pages were verified in the local build. Their public URLs had no deployed pages at the time of the audit.

## Files by feature

| Area | Main files |
| --- | --- |
| Python engine | `main.py`, `automation.py`, `job_collector.py`, `job_classifier.py`, `job_validator.py`, `content_generator.py`, `duplicate_checker.py`, `publisher.py`, and `database.py` in `ai-engine` |
| CMS | `AdminJobsSection.tsx`, `JobAutomationPanel.tsx`, `JobFormModal.tsx`, and `src/lib/jobAutomation.ts` |
| Public pages and SEO | `JobCard.tsx`, `JobDetails.tsx`, `functions/jobs/[jobId].ts`, `functions/jobs-sitemap.xml.ts`, `CareerResources.tsx`, `SitePolicy.tsx`, and `public/robots.txt` |
| Database | `20261214000000_job_automation.sql`, the generated database types, and `supabase/tests/job_automation.sql` |
| Operations | `.env.example` in both projects, `config/sources.json` in the engine, and `.github/workflows/job-automation.yml` in Uyarcha |

## Release checklist

- Verify a full staging session with MFA and make sure the review state, role changes, and direct publication guard behave as expected.
- Verify current and expired URLs and both the public and staff views. Use the Rich Results Test on a single authorized, complete vacancy before relying on Google Jobs markup.
- Confirm applicant geography and the employer's permission to publish before enabling structured data. For a vacancy without a known deadline, continue checking the source while it is listed.
- Expand the evaluation set with accurately labelled real Uyarcha examples. The bundled samples are synthetic and measure basic workflow behavior only.
- Verify the publisher account's settings and live public mobile layout before any production release.

The [staging verification and gated production commands](job-automation-release.md) contain the migration inventory, backup and recovery plan, and release evidence.
