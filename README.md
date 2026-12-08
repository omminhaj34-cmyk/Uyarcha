# Uyarcha  Modern Tech Blog & CMS

Uyarcha is a high-performance tech blogging platform and CMS built with Vite, React 18, TypeScript, Tailwind CSS, shadcn/ui, and a Supabase backend.

Live site: [https://uyarcha.tech](https://uyarcha.tech)

---

## Architecture Overview

- **Frontend**: Vite + React 18 + TypeScript + React Router v6
- **State Management & Caching**: TanStack React Query v5
- **Styling**: Tailwind CSS + shadcn/ui (Radix UI primitives)
- **Database & Auth**: Supabase PostgreSQL with Row Level Security (RLS) & Supabase Auth + TOTP Multi-Factor Authentication (AAL2)
- **Storage**: Supabase Storage for secure media uploads with strict MIME validation
- **Serverless / Edge Functions**: Supabase Edge Functions (Deno + Resend + Cloudflare Turnstile verification)
- **Hosting**: GitHub Pages publishes the root of the `gh-pages` branch at `https://uyarcha.tech`.

---

## Getting Started

### Prerequisites

- Node.js 22 or higher
- npm (v9 or higher)
- A Supabase project

### 1. Install dependencies

```powershell
npm ci
```

Run this from the project root after extracting `Uyarcha-AdSense-Final.zip` or checking out the source.

### 2. Configure Environment Variables

Copy `.env.example` to `.env` if you need a new environment file:

```powershell
Copy-Item -LiteralPath .env.example -Destination .env
```

Set your project values in `.env`:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
# Set this if the contact function uses Turnstile
# VITE_TURNSTILE_SITE_KEY=your-turnstile-site-key
```

Use Uyarcha's existing Supabase project URL and public anon or publishable key. The contact function uses `RESEND_API_KEY` and, when configured, `TURNSTILE_SECRET_KEY` and `CONTACT_RECIPIENT_EMAIL` in Supabase Edge Function secrets. The AdSense publisher ID is configured in `index.html` and `public/ads.txt` and needs no environment variable.

### 3. Database Setup

For a new Supabase project, apply the migrations in `supabase/migrations/` in order using the Supabase CLI or SQL Editor. Skip this step when deploying the included build to the existing Uyarcha project.

```bash
# Using Supabase CLI:
supabase db push

# Or run the SQL from:
# supabase/migrations/20261012000000_security_and_rls_lockdown.sql
```

### 4. Run Locally

```bash
npm run dev
```

The application uses port 8080 and serves HTTPS when local certificates are configured.

### 5. Production Build & Sitemap Generation

```bash
npm run build
npm run verify:adsense
```

The build reads published, non-deleted articles from Supabase and generates visible HTML, metadata, and a sitemap in `dist/`. Rebuild and redeploy after publishing, editing, or unpublishing an article to refresh the static pages and sitemap.

## Deploy to uyarcha.tech

The ZIP includes a built `dist/` folder for the existing Uyarcha Supabase project. You can publish those files directly or rebuild with the environment above. In GitHub, keep **Settings → Pages → Build and deployment** set to **Deploy from a branch**, branch `gh-pages`, folder `/(root)`, with custom domain `uyarcha.tech`. The source files and environment file do not belong on the Pages branch.

With write access to the repository, run these commands in PowerShell from the extracted project directory. They replace the files in a fresh clone of the Pages branch with the contents of `dist/`, including `CNAME`, `.nojekyll`, and `404.html`.

```powershell
$buildPath = (Resolve-Path -LiteralPath '.\dist').Path
$tempPath = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).Path
$releasePath = Join-Path $tempPath ('Uyarcha-pages-' + [guid]::NewGuid().ToString('N'))
git clone --branch gh-pages --single-branch https://github.com/omminhaj34-cmyk/Uyarcha.git $releasePath
if ($LASTEXITCODE -ne 0) { throw 'Could not clone the GitHub Pages branch.' }

$clonedPath = (Resolve-Path -LiteralPath $releasePath).Path
$cloneRoot = git -C $clonedPath rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0 -or
    $clonedPath -ne $releasePath -or
    [IO.Path]::GetFullPath($cloneRoot) -ne $clonedPath) {
    throw 'The release folder is not the fresh Pages clone.'
}
git -C $clonedPath rm -r -- .
if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the fresh Pages clone.' }
Get-ChildItem -LiteralPath $buildPath -Force | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $clonedPath -Recurse -Force -ErrorAction Stop
}
git -C $clonedPath add -A
if ($LASTEXITCODE -ne 0) { throw 'Could not stage the Pages release.' }
git -C $clonedPath diff --cached --stat
git -C $clonedPath commit -m 'Deploy Uyarcha AdSense verification'
if ($LASTEXITCODE -ne 0) { throw 'Could not commit the Pages release.' }
git -C $clonedPath push origin gh-pages
```

When GitHub Pages finishes publishing, check the seller file and the script on the live site:

```powershell
curl.exe -fsS https://uyarcha.tech/ads.txt
curl.exe -fsS https://uyarcha.tech/blog/ | Select-String -SimpleMatch 'adsbygoogle.js?client=ca-pub-8996208740213790'
```

## AdSense verification and consent

1. In AdSense **Ads → Overview**, leave Auto ads off for `uyarcha.tech` during review. The public HTML contains one official async AdSense script. The app renders no manual ad slots. [Google Auto ads settings](https://support.google.com/adsense/answer/9262418)
2. After the Pages deployment, open **Sites → uyarcha.tech**, select the AdSense code snippet, and verify ownership. AdSense can also verify the matching seller entry at the site root. Google only serves ads after the site reaches **Ready**. [Google site verification](https://support.google.com/adsense/answer/7584263) · [AdSense site status](https://support.google.com/adsense/answer/12131223)
3. Before enabling ads, create and publish Google's certified message in **Privacy & messaging → European regulations** for `uyarcha.tech`. Set the privacy policy URL to `https://uyarcha.tech/privacy-policy/` and offer consent, refusal, and preference management. Configure any other applicable regional messages. Uyarcha's cookie controls save site preferences. Google's message collects advertising consent and supplies its revocation link on approved sites. [Create a European regulations message](https://support.google.com/adsense/answer/10960768) · [Consent revocation](https://support.google.com/adsense/answer/10959060)

GitHub Pages serves these static files without applying `_headers`. The included `_headers` preserves the site's existing protections on hosts that recognize it and allows the known AdSense and consent endpoints. If an enforcing CSP is added through another host or proxy for live ad serving, use Google's per-response nonce and `strict-dynamic` configuration. [Google AdSense CSP guidance](https://support.google.com/adsense/answer/16283098)

---

## Admin Portal & Security

- Access the admin portal at `/admin`.
- Authentication uses real Supabase Email/Password authentication.
- Access requires a verified record in `public.profiles` where `role = 'admin'`.
- Supports Supabase TOTP Multi-Factor Authentication (AAL2).
- Automatic session inactivity sign-out after 30 minutes.
- Client-side login attempt throttling (30s lockout after 5 consecutive failures).
- Content sanitization (DOMPurify) and Zod schema validation on story inputs.

---

## License

This project is private and proprietary. All rights reserved.
