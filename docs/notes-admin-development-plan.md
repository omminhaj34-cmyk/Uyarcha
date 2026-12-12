# Notes portal and unified CMS development plan

## Repository baseline

- Work on `feature/notes-admin-cms`. The starting commit was on `main` and matched its local `origin/main` reference. The two local ZIPs and `supabase/.temp/` already existed in the working tree.
- The frontend uses React 18, TypeScript, Vite, React Router 6, TanStack Query, Tailwind, and shadcn/ui. Lucide, Recharts, React Quill, and DOMPurify are already installed.
- `src/SiteRoutes.tsx` is shared by the browser and the production prerenderer. The public layout, navbar, SEO helper, and query providers can serve the new routes. The prerenderer currently reads published articles, jobs, and certificates through Supabase, writes directory-index HTML and a sitemap, and preserves the article canonical rules.
- `/admin` currently combines the Articles, Jobs, and Certificates tools in tabs. `ProtectedRoute` uses Supabase Auth with email/password and TOTP. The existing RLS helper checks the legacy `profiles.role`; database enforcement of MFA needs to match the browser.
- The three tracked migrations harden the existing Supabase project. The first expects an existing `posts` table. Public RLS limits article, job, and certificate reads by publication state. Existing image buckets are named `Image` and `images`. The linked production catalog requires authorized access for an independent schema comparison.
- The Contact form uses the `send-contact-email` Edge Function and Resend, with optional Turnstile. Its validated submissions can feed the CMS inbox with the existing delivery flow.
- The repository documents Cloudflare Pages production on `main` with `dist` output. The public GA4 and AdSense tags are in `index.html`; `public/_headers`, `public/robots.txt`, `public/ads.txt`, and `scripts/verify-adsense.ts` define the current SEO and verification contract.
- Baseline ESLint reported nine Fast Refresh warnings. The TypeScript build reported two errors in the homepage's infinite-query prefetch. In the default Windows sandbox, esbuild could not read the parent path needed to load the Vite and Vitest configs.

## Phases and acceptance checks

1. **Database and storage.** Add the KTU taxonomy, reusable subject assignments, notes, media registry, events, activity logs, inbox, and settings in additive migrations. Seed only the requested university, years, branches, semesters, and resource categories. Implement explicit public projections, private storage, AAL2 roles, and transactional publishing. Run migration and role checks against an isolated PostgreSQL database before using a Supabase preview project.
2. **Admin shell.** Keep the existing Supabase sign-in and TOTP enrollment. Build the responsive sidebar, session profile, notifications, section search, and data-driven overview. Preserve legacy administrator access through a role mapping and check authorization in database policies.
3. **Notes and academic CMS.** Implement taxonomy CRUD, subject reuse, searchable and pageable note management, draft review, bulk actions, and preview. Validate PDF and image signatures at the media endpoint, record upload progress, and keep file attachment changes atomic. Verify that published references prevent deletion and that replacing a note's file leaves the previous upload recoverable until it is safe to clean up.
4. **Public portal.** Add Notes to both navbar layouts and the existing global search. Build searchable subject cards, academic breadcrumbs, category tabs, featured and recent resources, subject and note detail pages, published PDF preview, downloads, and sharing. Verify anonymous access, filter resets, display of empty and error states, and visibility after publication and archival.
5. **Existing management and settings.** Reuse the existing article, job, and certificate editors. Connect internships to the existing employment type and expose the inbox, users, activity, and settings. Verify legacy paths and data remain usable.
6. **Analytics and SEO.** Preserve the GA4 property and AdSense seller record. Record study, job, and certificate activity, display live CMS metrics, and provide explicit credential states for external reports. Keep the existing prerendered pages and add live Notes route responses and sitemap entries through narrowly scoped Pages Functions. A published Notes resource then becomes discoverable without a site rebuild. Use an explicit course path for additional courses when the shorter academic route is ambiguous.
7. **Verification and handoff.** Run lint, Vitest, TypeScript, the production build, AdSense verification, and isolated database checks. Verify public, admin, and deep-link routes. Document the preview migration and bindings, role bootstrap, outstanding live checks, approval gates, and rollback. Leave the production database, DNS, and hosting settings untouched.

## Access model

| Role | Access |
| --- | --- |
| Super Admin | All CMS sections, existing content, publishing and deletion, users, settings, and reporting |
| Editor | Existing editorial tools, Notes publishing and review, taxonomy management, and approved media uploads |
| Contributor | Own Notes drafts and uploads, with submission for review |

Existing legacy `admin` profiles retain full CMS access after completing MFA. The legacy default `editor` value does not confer new privileges. Assign Editor or Contributor explicitly through the CMS.
