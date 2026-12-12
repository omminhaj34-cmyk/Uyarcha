# Production admin authentication repair

## Diagnosis before the repair

The linked Supabase project is **uyarcha** (`wegmsnuotmcdgqudhpov`). The frontend selects `profiles.id`, `profiles.role`, and `profiles.cms_role`. It also calls `cms_role()` after MFA. Before the repair, production had the legacy columns `id`, `role`, and `created_at`. The public REST API returned PostgreSQL error `42703` for `cms_role` and the role RPC was absent.

The repository’s Notes schema migration originally contained the role column and helpers. Production has no `supabase_migrations.schema_migrations` table. The live catalog confirmed that the CMS authorization changes were absent. The local Supabase stack was unavailable at `127.0.0.1:54322`. All eight local SQL migration files were applied in order to an isolated PostgreSQL test instance.

The read-only catalog check confirmed one existing Auth account for `uyarchatech@gmail.com`, a confirmed email, a verified TOTP factor, and the legacy `admin` profile. The production profile table has RLS enabled. Authenticated users have a table-level SELECT grant and a policy for their own profile. The migration revokes client-side role writes, preserves the SELECT policy used before MFA, and verifies the effective CMS role server-side at AAL2. Explicit roles are `super_admin`, `editor`, and `contributor`. A legacy administrator retains Super Admin access at AAL2. The legacy default `editor` grants no CMS access. [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa) · [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)

The same inspection found existing policies and grants that permit anonymous post and certificate writes, anonymous Storage uploads, and job writes by any authenticated account. These findings concern the current production content policies. The approval requested here covers the profile authorization repair and the verified administrator’s role. The Notes schema and dashboard database functions still need their own deployment.

## Read-only PowerShell preflight

Run from the repository root with the existing Supabase CLI login. The inspection reports the project reference, profile policies, effective grants, and the named administrator’s role state. It returns no user IDs, passwords, or MFA secrets. The CLI read-only flag uses Supabase’s enforced read-only mode for hosted queries. [Supabase CLI hosted and local targets](https://supabase.com/docs/guides/local-development/local-and-hosted-projects)

```powershell
$projectRef = 'wegmsnuotmcdgqudhpov'
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file 'supabase/ops/inspect_cms_profile_authorization.sql'
Get-ChildItem -LiteralPath 'supabase/migrations' -Filter '*.sql' | Sort-Object Name | Select-Object -ExpandProperty Name
```

## Approved production repair

The approved repair was applied on 12 December 2026 with the two targeted SQL files below. The first file installs the authorization contract. The second requires exactly one confirmed account that already has the legacy `admin` profile and updates its CMS role to `super_admin`. Both operations can be retried with approval.

```powershell
$projectRef = 'wegmsnuotmcdgqudhpov'
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --yes --file 'supabase/migrations/20261211235959_cms_profile_authorization.sql'
if ($LASTEXITCODE -ne 0) { throw 'Profile authorization migration failed. Stop before assigning the role.' }

npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --yes --file 'supabase/ops/grant_existing_uyarcha_super_admin.sql'
if ($LASTEXITCODE -ne 0) { throw 'Administrator role assignment failed. Check the account against the preflight.' }

npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file 'supabase/ops/inspect_cms_profile_authorization.sql'
```

Use the [profile migration](../supabase/migrations/20261211235959_cms_profile_authorization.sql) and [guarded administrator grant](../supabase/ops/grant_existing_uyarcha_super_admin.sql) in that order if applying through the Supabase SQL Editor. The targeted SQL execution does not register historical migration versions. Review the actual schema and missing ledger before running a bulk migration push. [Supabase migration history](https://supabase.com/docs/reference/cli/supabase-migration-list)

The migration requests a PostgREST schema refresh. The postflight should show `cms_role` in the profile columns, the role RPC and its three-value constraint, RLS enabled, authenticated SELECT granted, and authenticated role updates denied. The existing administrator should report `legacy_role = admin` and `cms_role = super_admin`. [Supabase schema cache](https://supabase.com/kb/troubleshooting/refresh-postgrest-schema)

## Verified production result

The production postflight confirmed the account’s explicit `super_admin` role, the existing verified TOTP factor, and the new three-value CMS role constraint. RLS is enabled. Authenticated users can read their own profile and have no direct role-update grant. The live API denied anonymous profile reads and anonymous role lookups. A fresh browser reached the sign-in form at [`/admin/`](https://uyarcha.tech/admin/).

The account holder can complete the live MFA sign-in at [`/admin/`](https://uyarcha.tech/admin/). The separate `/admin/login/` route returned HTTP 404 on the current live site. Notes data and the new dashboard’s reporting depend on the remaining CMS migrations.

## Local verification

- The repair and role assignment passed on an isolated PostgreSQL fixture matching the production profile schema. Retrying both SQL files preserved the existing account and its role.
- The account guard rejected a profile without the legacy admin role and an Auth account without a confirmed email.
- The profile security regression passed self-only SELECT, AAL2 authorization, all three role values, and direct role-write denial. The complete Notes migration sequence and previous Notes regression also passed.
- The frontend keeps the CMS closed on a missing column, invalid role, or unsuccessful server confirmation. The browser shows an actionable migration message when the column is missing.
- All 24 automated tests passed. TypeScript passed and ESLint reported zero errors with the nine existing Fast Refresh warnings.

See [the profile SQL regression](../supabase/tests/cms_profile_authorization.sql) and [the frontend authentication tests](../src/test/adminAuth.test.tsx).
