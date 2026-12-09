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
- **Hosting**: Cloudflare Pages builds the frontend from GitHub for `https://uyarcha.tech`.

---

## Getting Started

### Prerequisites

- Node.js 24.19.0 (Cloudflare and verification version)
- npm (bundled with Node.js)
- A Supabase project

### 1. Install dependencies

```powershell
npm ci
```

Run this from the project root after extracting `Uyarcha-Cloudflare-Pages.zip` or checking out the source.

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

Both existing editions of “AI vs Human Jobs” keep their URLs and full bodies. When both editions are published with the same title, the shorter edition points to the full edition as canonical, and the sitemap lists the full edition.

## Deploy to Cloudflare Pages

Import the existing `omminhaj34-cmyk/Uyarcha` repository from **Workers & Pages → Create application → Pages → Connect to Git**. Extract the ZIP into the repository root and review the changes before committing them to `main`. Apply the source deletions too, including `public/sitemap.xml` and `src/components/AdSenseSlot.tsx`. The ZIP’s `dist/` is a verified build snapshot for inspection. Cloudflare builds `dist/` from Git on each deploy. Keep `dist/`, `.env`, local certificates, and the ZIP out of the commit. [Cloudflare Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/)

| Setting | Value |
| --- | --- |
| Framework preset | React (Vite) |
| Production branch | `main` |
| Root directory | Repository root (leave blank) |
| Build command | `npm ci --include=dev && npm run build && npm run verify:adsense` |
| Build output directory | `dist` |
| Build system | Version 3 |

Set these variables for **Production** before the first build. Use the same settings for **Preview** builds if you enable them.

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `24.19.0` |
| `SKIP_DEPENDENCY_INSTALL` | `1`. The build command installs the npm lockfile explicitly. |
| `VITE_SUPABASE_URL` | `https://wegmsnuotmcdgqudhpov.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | The existing project’s public `anon` or publishable API key. Use the value from the working site’s `.env` or the Supabase project’s API Keys page. |
| `VITE_TURNSTILE_SITE_KEY` | Optional. Set the existing public widget key if the deployed contact function requires Turnstile. The tested configuration leaves it unset. |

Vite exposes `VITE_*` values in the browser bundle. Keep service-role keys, database credentials, `RESEND_API_KEY`, and `TURNSTILE_SECRET_KEY` out of Pages variables. The contact function reads its existing secrets on Supabase, including `CONTACT_RECIPIENT_EMAIL` if configured. Pages runs a static frontend. Supabase continues to own authentication, MFA, storage, database operations, and the contact Edge Function. [Cloudflare build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Cloudflare build image](https://developers.cloudflare.com/pages/configuration/build-image/)

### Cut over the existing domain

1. Deploy `main` and test the assigned `*.pages.dev` URL before changing DNS. Check `/ads.txt`, `/robots.txt`, `/sitemap.xml`, direct article links, `/admin/`, `/jobs/`, `/certificates/`, and both `/internship/` and `/internships/`. An unknown route should return HTTP 404. The generated HTML has production canonicals and the Pages hosts send `X-Robots-Tag: noindex`. The existing contact function permits the production origin and HTTP localhost, so test delivery on `https://uyarcha.tech` after cutover.
2. Add `uyarcha.tech` as a zone in the same Cloudflare account as the project. Its nameservers currently belong to the registrar’s DNS provider. Copy and verify the existing DNS records, including email and verification records. Keep the GitHub Pages web records during nameserver setup. Update the registrar to the Cloudflare-assigned nameservers and follow Cloudflare’s DNSSEC guidance if the current zone is signed. [Cloudflare DNS setup](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)
3. Once the zone is active and the preview is healthy, open the Pages project’s **Custom domains → Set up a custom domain**. Add `uyarcha.tech` and `www.uyarcha.tech`. Replace the old GitHub Pages apex A/AAAA records and `www` CNAME as needed so these web hostnames use the records Cloudflare Pages provisions. Keep the prior records available for rollback. Wait for both domains and their TLS certificates to become active. [Pages custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/)
4. In the Cloudflare zone’s Redirect Rules, add a **301** for `http.host eq "www.uyarcha.tech"` with dynamic target `concat("https://uyarcha.tech", http.request.uri.path)` and **Preserve query string** enabled. Enable **Always Use HTTPS** for the zone. Confirm that `http://uyarcha.tech/ads.txt` and `https://www.uyarcha.tech/ads.txt` both reach `https://uyarcha.tech/ads.txt`. [Cloudflare Single Redirects](https://developers.cloudflare.com/rules/url-forwarding/single-redirects/settings/)
5. On the production hostname, check that `ads.txt` returns HTTP 200 as plain text with `google.com, pub-8996208740213790, DIRECT, f08c47fec0942fa0`. Open a sitemap article with JavaScript disabled and verify its visible body and canonical. Check the public listings and admin sign-in, and test the contact form on the production origin.

Keep the current GitHub Pages deployment available during validation. Should you need to switch back, restore its web DNS records. After each publish, edit, unpublish, or deletion in Supabase, redeploy Cloudflare Pages from `main` to refresh the static pages and sitemap. Do the same when a scheduled article becomes public. Until that build completes, the browser can load a newly published article from Supabase, while a direct crawler request can still receive the fallback HTTP 404. The generated snapshot may continue serving the previous version of edited or unpublished content until deployment.

## AdSense verification and consent

- Keep the existing `uyarcha.tech` site entry during the pending review. The homepage has the matching verification meta tag, public pages have the official async script, and `/ads.txt` has the matching seller record. The build emits zero manual ad slots or advertisement placeholders. Leave Auto ads off in the AdSense account during review. [Google site verification](https://support.google.com/adsense/answer/7584263) · [AdSense site status](https://support.google.com/adsense/answer/12131223)
- If AdSense still shows **Not found** after the live endpoint passes, select **Sites → uyarcha.tech → Check for updates**. [Google ads.txt guide](https://support.google.com/adsense/answer/12171612?hl=en)
- Before enabling ads, configure and publish Google’s certified consent message for applicable regions under **Privacy & messaging**. Use `https://uyarcha.tech/privacy-policy/` as the policy URL. The site’s own preferences apply to site features. Google’s consent message handles advertising choices. [Google privacy and messaging](https://support.google.com/adsense/answer/10960768)
- Pages applies the static security policies in `public/_headers`. Public pages enforce frame, base URL, and plugin protections with broad compatibility for Google’s scripts and consent services. Admin also restricts executable scripts to the site origin. If you add script controls for public AdSense pages later, use Google’s per-response nonce guidance. [Google AdSense CSP guidance](https://support.google.com/adsense/answer/16283098)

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
