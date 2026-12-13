# Supabase production migration reconciliation

The read-only production inspection for `wegmsnuotmcdgqudhpov` found eight recorded versions from `20261211235959` through `20261212000006`. The three October versions and the three new Notes versions are absent. The live Notes table has zero rows and still has the Drive release's subject, category, and distribution-rights requirements. [Catalog inspection SQL](../supabase/ops/inspect_legacy_migration_history.sql)

| Historical version | Verified in production | Required before recording the version |
| --- | --- | --- |
| `20261012000000` | `pgcrypto` and `pg_trgm`, Profiles, Posts, Certificates, existing primary and foreign keys, published-content RLS, and the public `Image` bucket. `posts_slug_key` and `posts_views_idx` cover the older slug and view-count indexes. | Restore the nullable `posts."readTime"` column, `categories`, `tags`, `post_tags`, four other post indexes, the certificate visibility index, and the legacy bucket settings. |
| `20261015000000` | Jobs table, primary key, all original columns, validated work arrangement and status checks, and the employment type check including `Contract`. | Restore the `Remote` and `Full-time` defaults and the three missing B-tree indexes. |
| `20261015000001` | `pricing_type`, `price`, and `currency` have the expected types, nullability, and defaults. Both pricing checks and the pricing index are valid. All 12 certificates satisfy the pricing rules. | Safe to record after approval based on the existing schema. |

The newer CMS migrations supersede the October role helper, article view counter, and content and Storage policies. The active `cms_role`, `is_admin`, `cms_can_edit`, `increment_views`, and the audited Notes, Storage, and search routines matched the newer migration bodies. Profiles can be read by their owner. MFA-gated Editors can edit content, and Super Admins control deletion. An anonymous reader can see only visible posts, jobs, and certificates. Existing job types and UTC article publication behavior remain supported. [Profile authorization migration](../supabase/migrations/20261211235959_cms_profile_authorization.sql) · [CMS publication migration](../supabase/migrations/20261212000005_cms_publication_and_audit.sql)

The reconciliation adds missing objects and defaults. The new taxonomy tables use the MFA-aware Super Admin helper, and public post-tag bindings are scoped to visible posts. The `Image` bucket has 31 existing objects, including one with `application/octet-stream`. The migration fills the missing 5 MiB upload limit and image MIME allowlist, creates the empty `images` alias with the same upload rules, and retains the current bucket visibility and objects. Existing public file URLs continue to use the bucket's public read access. [Reconciliation migration](../supabase/migrations/20261212235959_legacy_schema_reconciliation.sql) · [Supabase bucket access and upload limits](https://supabase.com/docs/guides/storage/buckets/fundamentals)

The isolated rehearsal used the same Supabase CLI version, a production-shaped schema, and a copy of the observed migration ledger. It preserved existing rows, Storage objects, RLS policies, and CMS helpers. After reconciling the fixture ledger, `db push --dry-run` listed exactly the three Notes files, and the isolated push applied those files. All nine SQL suites, all 56 Vitest tests, TypeScript, and the production build passed. Production Jobs, Certificates, Blog, Notes, Search, sitemap, and the admin shell responded to read-only HTTP checks.

## Production sequence after approval

Run from the repository root in Windows PowerShell. First repeat the catalog inspection and confirm that the starting schema and ledger still match the review. Then apply the forward reconciliation migration by itself so the later `db push` can contain exactly the three Notes migrations. The source files and SHA-256 hashes can be reviewed before approval.

```powershell
$projectRef = 'wegmsnuotmcdgqudhpov'
$reconciliation = 'supabase/migrations/20261212235959_legacy_schema_reconciliation.sql'
$inspection = 'supabase/ops/inspect_legacy_migration_history.sql'

npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file $inspection
if ($LASTEXITCODE -ne 0) { throw 'Production catalog inspection failed.' }
Get-FileHash -Algorithm SHA256 -LiteralPath $reconciliation
```

After approval, apply the forward SQL and rerun the inspection. Before repairing the ledger, verify the new taxonomy tables and RLS, nullable `readTime`, both job defaults, the eight indexes, both legacy buckets and their limits, and the certificate pricing checks. Compare existing helper fingerprints, policies, and Storage counts with the first inspection.

```powershell
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --yes --file $reconciliation
if ($LASTEXITCODE -ne 0) { throw 'Legacy schema reconciliation failed.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file $inspection
if ($LASTEXITCODE -ne 0) { throw 'Reconciled schema verification failed.' }
```

Once those effects are verified, record the three October versions and the forward reconciliation version. `migration repair` records history without replaying that version's SQL. `--skip-vault` keeps Vault outside the two push commands. [Supabase migration history](https://supabase.com/docs/guides/deployment/database-migrations) · [Supabase CLI reference](https://supabase.com/docs/reference/cli/supabase-db-push)

```powershell
$verifiedVersions = @('20261012000000', '20261015000000', '20261015000001', '20261212235959')
npx.cmd --yes supabase@3.6.0 migration repair "--remote=$projectRef" --yes --status applied @verifiedVersions
if ($LASTEXITCODE -ne 0) { throw 'Migration ledger repair failed.' }
npx.cmd --yes supabase@3.6.0 db push "--remote=$projectRef" --dry-run --skip-vault
if ($LASTEXITCODE -ne 0) { throw 'Production dry run failed.' }
```

The production dry run must list these three files before the approved push proceeds.

- `20261213000000_notes_optional_metadata.sql`
- `20261213000001_notes_slug_safety.sql`
- `20261213000002_notes_publication_validation.sql`

```powershell
npx.cmd --yes supabase@3.6.0 db push "--remote=$projectRef" --skip-vault --yes
if ($LASTEXITCODE -ne 0) { throw 'Production Notes migration failed.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only --file 'supabase/ops/inspect_notes_publication_release.sql'
if ($LASTEXITCODE -ne 0) { throw 'Notes publication schema verification failed.' }
npx.cmd --yes supabase@3.6.0 db query "--remote=$projectRef" --read-only 'select version, name from supabase_migrations.schema_migrations order by version'
if ($LASTEXITCODE -ne 0) { throw 'Production ledger verification failed.' }
```

The deployed Pages bundle observed during the audit still contains the old curriculum and rights checks. The revised editor passed the four-field workflow on an isolated site. Confirm the live editor after a separately approved Pages release of the reviewed application changes. Verify the database RPCs with a rollback-only fixture, then check public Notes, global search, sitemap, Jobs, Certificates, Blog, and the admin authorization boundary.
