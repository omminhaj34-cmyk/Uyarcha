# Uyarcha local staging verification

Reviewed on 15 December 2026, India time. The rehearsal used a disposable local Supabase stack with PostgreSQL 17, GoTrue Auth, PostgREST, and TOTP enabled. Production was queried read-only for the migration ledger. The existing Uyarcha project had no hosted preview branch.

The follow-up [dependency security review](job-automation-security-review.md) records the updated audit, remaining risks, and verification on the patched lockfile.

## Workspace and migration inventory

Uyarcha's working revision and GitHub's read-only `main` ref both resolved to `17180392d0d9d357bb4b98911532828619069008`. The staged index was empty. The clean lockfile build exposed a pre-existing Notes mutation type error. Passing the same implicit `undefined` explicitly fixed the type error without changing the Notes request. The initial working-tree changes matched the previous job automation implementation. No unrelated tracked or untracked changes were identified. Existing ignored artifacts, certificates, caches, and environment files remained outside the release. The sibling `ai-engine` directory has no Git metadata, so its files were reviewed directly and cannot be compared with a committed baseline.

The production ledger had 15 recorded versions and matched the 15 older migration files. The local CLI dry run, after bootstrapping those same versions, listed only `20261214000000_job_automation.sql`. The SQL was applied with native `psql` in the local stack and recorded as one version. No other migration was applied to any hosted project. The reviewed job migration SHA-256 is `E05CEF4BAAF1899E5B7529F4D54721B1AEA222E7077EC523599D0C0BE66DA6B1`.

The staging backup preceded the job migration. Its SHA-256 was `24C4F4526DC75025E2849CB386C253F6D63605F17B2F2D555A454F2342B52018`. A restore to a second local database recovered the 15-version ledger, the existing jobs RLS setting, and the CMS authorization function. The restored baseline lacked the new review table, as expected. See the [production backup and rollback plan](job-automation-release.md#backup-and-recovery) for the release-window backup.

## Test evidence

| Check | Result |
| --- | --- |
| Database regression | 10 SQL suites passed on PostgreSQL, including the jobs review tests and existing Notes, search, and CMS tests. |
| Authorization | Real GoTrue TOTP tokens verified AAL2 Editor access. AAL1 and Contributor requests were denied. Signed verification tests rejected invalid signatures, altered results, and replays. |
| Live collection | The Greenhouse board returned 15 India-relevant candidates. The cached Laya engine prepared one staging draft, and both anonymous public routes hid it. |
| Browser review | Edge used a real TOTP Editor session to edit the saved draft, run the official HTTPS link check, approve, and publish. The anonymous detail page and sitemap then showed the listing. |
| Duplicate, expiry and SEO | Concurrent normalized duplicates and repeats of a published source were blocked. Rechecking a withdrawn source sent the job to draft. An expired fixture disappeared from the detail page and sitemap. Confirmed structured data appeared for the authorized fixture and was omitted on preview. Local Wrangler also returned 200 for the published vacancy and 404 for the withdrawn vacancy, with the correct sitemap and robots entries. |
| Mobile and latency | The published detail fit a 390 px Edge viewport. The local edge handler and PostgREST read took a median 19.2 ms across eight requests. A single local Wrangler HTTP read took 192.1 ms. Production field performance remains unmeasured. |
| Manual Actions dry run | Executed the workflow's PowerShell step locally with an unreachable loopback Supabase URL. It wrote a JSON report for three prepared fixture drafts, two flags, and zero errors. The workflow is unpushed, so GitHub dispatch and artifact upload were not exercised. |
| Frontend | TypeScript and 61 Vitest tests passed. One initial Notes test timed out while concurrent inference was running and passed in the two-worker rerun. |
| Engine | 16 Python tests passed, including the cached model and verification-signature contract. |
| Laya evaluation | 36 curated fixtures across 16 target categories. Raw category matched 30 of 36. Title rules increased final category agreement to 33 of 36. Experience matched 36 of 36. Employment and work arrangement matched 36 of 36 using known provider fields. All 36 were flagged for review. |
| Clean build and AdSense | A clean lockfile installation passed TypeScript, all 61 frontend tests, the production-mode build, the AdSense HTML verifier, and the Wrangler Pages compilation. The staging build checked 15 generated public HTML files. The baseline production-data build had checked 21. The largest clean minified bundles were approximately 596 KB for the main chunk and 612 KB for the CMS. |
| Python dependencies | OSV returned no advisories for the 72 requested pinned package versions at the time of the query. |
| Web dependencies | The npm registry audit reported 20 affected entries in the existing lockfile, including 14 high and one critical. The critical finding was Windows tooling dependency `cross-spawn@7.0.6`. The clean install also confirmed DOMPurify `3.4.17` and React Router DOM `6.30.1` in the lockfile. Asset and command-path applicability still needs review. [cross-spawn advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) · [DOMPurify advisory](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q) |

The raw model mismapped Computer Vision, Data Analyst, SEO, Payroll, Technical Documentation, and Illustration fixtures. The deterministic title rules corrected the first three. The remaining misses were roles outside the configured specialist categories. The selected examples are illustrative and do not establish accuracy or review volume for the live feed.

## Release checklist

- [x] Confirm repo and migration inventory against the remote main ref and the production ledger.
- [x] Rehearse the one-file plan and database restoration in isolated PostgreSQL.
- [x] Verify RLS, MFA claims, draft confidentiality, signed verification, and earlier SQL suites.
- [x] Complete browser review, anonymous publish verification, concurrent deduplication, expiry, and broken-link withdrawal.
- [x] Run the expanded Laya evaluation and verify the local execution of the GitHub dry-run step.
- [x] Build and test a clean lockfile installation, compile the Pages worker, and verify its local public routes and crawler controls.
- [ ] Resolve or explicitly accept the inherited dependency findings, with the affected browser and Windows tooling paths reviewed separately.
- [ ] Confirm the production backup, Vault key, HTTPS Laya endpoint, and previous Cloudflare deployment ID at the approved release window.
- [ ] Review publisher settings and live indexing eligibility in the approved preview or production release.
- [ ] Record explicit approval before the migration, push, or deployment.

The staging functional checks passed. Production release is on hold pending dependency triage and approval. Use the [release plan and exact commands](job-automation-release.md) after approval. No changes were pushed and no production migration, deployment, or schedule was enabled.
