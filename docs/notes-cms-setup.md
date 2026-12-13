# Notes CMS setup and deployment

Use the optional metadata guide for the current editor and rollout. [Current release guide](notes-optional-metadata-release.md) · [Original Drive rollout](notes-drive-release.md)

## Preview project

1. Create or select an isolated Supabase project. Use a separate checkout for CLI linking if your current checkout is already linked to production.
2. For a blank project, run [`legacy-posts.sql`](../supabase/preview/legacy-posts.sql) in its SQL Editor. The first historical migration expects the legacy `public.posts` table. A restored Uyarcha preview already has it.
3. Link the CLI to the preview project and inspect the pending migrations. Apply the three historical migrations when they are pending, followed by the CMS profile authorization repair, four Notes migrations, search migration, CMS publication and activity migration, the Drive Notes migration, and the optional metadata, slug, and publication validation migrations.

```powershell
supabase link --project-ref PREVIEW_PROJECT_REF
supabase migration list
supabase db push --dry-run
supabase db push
```

The four Notes migrations create the schema, CMS workflows, reporting, and live discovery views in that order. KTU’s 2019 and 2024 schemes, B.Tech branches, and S1–S8 are seeded. Add curriculum assignments and shareable Drive URLs through the dashboard.

## Authentication and Edge Functions

In preview, enable email/password auth and TOTP. Disable public signup for the CMS project unless it is needed for another feature. Check the Supabase sign-in and verification rate limits. Create or invite the first administrator in **Authentication → Users**. Run the following in the SQL Editor using that account’s Auth user UUID. Existing legacy `admin` profiles already map to Super Admin.

```sql
insert into public.profiles (id, role, cms_role)
values ('REPLACE_WITH_AUTH_USER_UUID', 'admin', 'super_admin')
on conflict (id) do update set role = 'admin', cms_role = 'super_admin';
```

The first sign-in prompts for an authenticator code or enrollment. To grant additional roles, create or invite those accounts in Supabase Auth and use **User management** in Uyarcha. [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa)

```powershell
supabase functions deploy cms-media --project-ref PREVIEW_PROJECT_REF
supabase functions deploy cms-analytics --project-ref PREVIEW_PROJECT_REF
supabase functions deploy send-contact-email --project-ref PREVIEW_PROJECT_REF
```

`cms-media` and `cms-analytics` verify the user’s access token with Supabase Auth and check the database role and MFA level on every request. Their gateway JWT settings are in `supabase/config.toml`. The hosted Edge Functions use Supabase’s injected project URL and keys. The browser and Pages Function bindings only need the public key.

| Supabase Edge Function secret | Purpose |
| --- | --- |
| `CMS_ALLOWED_ORIGINS` | Optional, comma-separated exact preview origins |
| `CMS_PREVIEW_HOST` | Optional hostname such as `uyarcha.pages.dev`, including its branch preview subdomains |
| `RESEND_API_KEY` | Contact email delivery |
| `CONTACT_RECIPIENT_EMAIL` | Existing destination mailbox when configured |
| `TURNSTILE_SECRET_KEY` | Contact spam verification when Turnstile is enabled |
| `GA4_PROPERTY_ID` and `GA4_SERVICE_ACCOUNT_JSON` | Optional GA4 reports |
| `ADSENSE_ACCOUNT_ID`, `ADSENSE_CLIENT_ID`, `ADSENSE_CLIENT_SECRET`, and `ADSENSE_REFRESH_TOKEN` | Optional AdSense reports |

Set secrets through the Supabase dashboard or from a local secrets file using `supabase secrets set --env-file .env.secrets --project-ref PREVIEW_PROJECT_REF`. For GA4, enable the Analytics Data API in Google Cloud and grant the service account **Viewer** access to the GA4 property. Use the numeric property ID. For AdSense, enable the Management API and authorize the publisher account using the `adsense.readonly` OAuth scope. Leave the reporting credentials unset until the integrations are ready. The reports show **Integration required** when credentials are missing. [GA4 Data API setup](https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart) · [AdSense reporting API](https://developers.google.com/adsense/management/reference/rest/v2/accounts.reports/generate)

## Cloudflare Pages preview

Use the existing Git-connected project. Enable a preview for `feature/notes-admin-cms`, then push the branch after review. Set the build and runtime values for the **Preview** environment before building.

| Setting | Value |
| --- | --- |
| Repository | `omminhaj34-cmyk/Uyarcha` |
| Production branch | `main` |
| Build command | `npm ci --include=dev && npm run build && npm run verify:adsense` |
| Build output | `dist` |
| Root directory | Repository root |
| `NODE_VERSION` | `24.19.0` |
| `SKIP_DEPENDENCY_INSTALL` | `1` with the build command above |
| `VITE_SUPABASE_URL` | Preview Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Preview project’s anon or publishable key |
| `VITE_TURNSTILE_SITE_KEY` | Optional preview Turnstile site key |

Pages needs the public URL and key available to both Vite at build time and the Functions at runtime. The Git-connected build includes the top-level `functions/` directory. A local equivalent is `npx wrangler pages dev dist --env-file .env.preview` after building with the same public values. Preview domains receive `X-Robots-Tag: noindex`. [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Pages Functions routing](https://developers.cloudflare.com/pages/functions/routing/)

Use preview accounts for each role and a test Drive link. Confirm the Contributor can save and submit a draft, the Editor can publish it, and the Super Admin can manage roles. Check the public URL in a signed-out window before and after publishing. Open the Drive link in a new tab and verify the resource in `/sitemap.xml`. Archive the resource and repeat the signed-out checks. Test the contact form with an approved preview mailbox or confirm inbox-only delivery. Verify the Jobs and Certificates pages, `/ads.txt`, and the admin deep links on a phone-width viewport.

Run the isolated database test with `psql -v ON_ERROR_STOP=1 -f supabase/tests/notes_cms.sql` using a disposable test connection. It creates synthetic accounts and records inside a transaction and rolls back at the end.

## Production approval and release

See the [CMS and global search production repair](cms-production-repair.md) for the inspected production baseline and the exact transactional rollout. Follow the versioned sequence for new preview projects.

Get approval for the production migrations, Edge Function deploys, and merge after the preview acceptance checks pass. Confirm a database backup is available and record the current Pages deployment and Edge Function versions. Compare the linked project’s migration history and policies on `profiles`, `posts`, `jobs`, `certificates`, and `storage.objects` with the tracked baseline. Review any out-of-band policies before applying the upgrade.

Keep the existing production Pages build and bindings. Apply the pending additive migrations, deploy the three Edge Functions, and verify the existing administrator with MFA. Merge the reviewed branch to `main` only when those checks pass. Validate the live pages and dashboard from the existing domain after Cloudflare finishes the Git deployment. Domain, DNS, and Git integration changes are outside this release.

The sitemap incorporates newly eligible Notes entries on request. The existing articles and static listings refresh on a normal Pages rebuild. AdSense uses the verified publisher and seller record. Keep Google’s privacy message configured where required, and use Auto Ads page exclusions for Notes resources, job, and internship URLs if Auto Ads are enabled. [Google AdSense page exclusions](https://support.google.com/adsense/answer/9262311)

## Rollback

In Cloudflare Pages, select the last verified production build and use **Rollback to this deployment**. Validate homepage, Jobs, Certificates, Contact, and MFA after rollback. Revert the frontend change on `main` before the next production Git build to prevent immediate reintroduction. [Cloudflare Pages rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/)

Keep the additive database migrations and uploaded files while recovering the frontend. The previous UI can still use legacy administrator accounts with MFA. If contact delivery regresses, restore the previous independently verified `send-contact-email` version. Preserve the current CMS rows and uploads for a forward fix. Any database restore or data removal requires separate approval and a verified backup.
