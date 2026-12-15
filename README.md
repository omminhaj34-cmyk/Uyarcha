# Uyarcha

Uyarcha is a career, education, and technology platform at [uyarcha.tech](https://uyarcha.tech). It runs on React, TypeScript, Vite, Tailwind CSS, Supabase, and Cloudflare Pages.

## Local development

Use Node.js 24.19.0 and npm. In PowerShell, use `npm.cmd` if your execution policy blocks `npm.ps1`.

```powershell
npm ci
npm run dev
```

Copy `.env.example` to `.env` when setting up a new checkout. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project URL and public anon or publishable key. Set `VITE_TURNSTILE_SITE_KEY` if the contact form requires Turnstile. Vite serves port 8080 and uses HTTPS when local development certificates are available.

The CMS requires the migrations and Edge Functions in the [setup and deployment guide](docs/notes-cms-setup.md). Use an isolated Supabase project for changes to roles, files, and publication.

## Public Notes and administration

- `/notes` is the public catalog. Visitors can filter published study resources by curriculum, module and type, and open them in Google Drive.
- `/admin` provides the dashboard and editorial tools. Sign in with Supabase Auth and complete TOTP MFA at `/admin/login`. Super Admin, Editor, and Contributor access is enforced in PostgreSQL and Storage.
- Assign subjects to verified curricula from **Academic → Subjects → Curricula**. Add only materials with documented distribution rights.
- The same dashboard manages Articles, Jobs, Internships, Certificates, the media library, contact messages, roles, settings, and reports.

## Validation and Pages build

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npm run verify:adsense
```

`npm run build` prerenders the core public pages and published articles into `dist`. Static articles and public listings refresh with the Pages build. The Notes routes and sitemap read current publication state through Cloudflare Pages Functions. Both existing editions of “AI vs Human Jobs” retain their URLs and existing canonical behavior.

The existing Pages project uses `main` for production, `npm ci --include=dev && npm run build && npm run verify:adsense` as its build command, and `dist` as its output directory. See the [setup and deployment guide](docs/notes-cms-setup.md) for runtime bindings, preview verification, the production approval gate, and rollback.

The verified AdSense publisher and `ads.txt` seller record are configured in the build. Public Notes detail pages, job and internship listings, and the CMS have ad-free initial HTML. GA4 reports are optional and use server-side credentials.

## Project documentation

- [Development plan](docs/notes-admin-development-plan.md)
- [Supabase setup and deployment](docs/notes-cms-setup.md)
- [Global search and deployment](docs/global-search.md)
- [CMS and global search production repair](docs/cms-production-repair.md)
- [Drive links for Notes and deployment](docs/notes-drive-release.md)
- [Database schema and security model](docs/notes-cms-schema.md)
- [Verification results and file inventory](docs/notes-cms-verification.md)

This project is private and proprietary. All rights reserved.

## Job automation

The Jobs and Internships CMS can use the sibling Python Laya project to collect and review employer listings. See [job automation setup and release notes](docs/job-automation.md) for Windows setup, staging, and review instructions.
