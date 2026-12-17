import {
  articlePath,
  publicPages,
  serializeJson,
  SITE_URL,
} from "../../src/lib/seo";

import type { Article } from "../../src/types/post";

import {
  asset,
  escapeMarkup as esc,
  siteHeaders,
  studyRead,
  type PagesContext,
} from "./pages";

import { readHomePosts } from "./postQueries";

function articleCards(posts: Article[]): string {
  return posts.map((post) => `
    <article class="rounded-xl border border-border bg-card p-5">
      <p class="text-sm font-semibold text-accent">
        ${esc(post.category)}
      </p>

      <h3 class="mt-2 font-display text-xl font-bold">
        <a href="${esc(articlePath(post.slug))}">
          ${esc(post.title)}
        </a>
      </h3>

      <p class="mt-3 text-muted-foreground">
        ${esc(post.excerpt)}
      </p>

      <a
        class="mt-4 inline-block font-semibold text-accent"
        href="${esc(articlePath(post.slug))}"
      >
        Read Article
      </a>
    </article>
  `).join("");
}

function section(
  heading: string,
  posts: Article[],
): string {
  if (!posts.length) return "";

  return `
    <section class="space-y-6">
      <h2 class="font-display text-2xl font-bold">
        ${esc(heading)}
      </h2>

      <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        ${articleCards(posts)}
      </div>
    </section>
  `;
}

async function adsEnabled(
  context: PagesContext,
): Promise<boolean> {
  try {
    const { data } = await studyRead<
      Array<{ ads_enabled: boolean }>
    >(
      context.env,
      "site_settings",
      {
        select: "ads_enabled",
        id: "eq.1",
        limit: "1",
      },
    );

    return data[0]?.ads_enabled === true;
  } catch {
    return false;
  }
}

function unavailable(
  context: PagesContext,
): Response {
  const headers = siteHeaders(
    context.request,
    "text/html; charset=utf-8",
    true,
  );

  headers.set("Cache-Control", "no-store");
  headers.set("Retry-After", "60");

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1"
        >
        <meta name="robots" content="noindex, follow">
        <title>Temporarily unavailable | Uyarcha</title>
      </head>

      <body>
        <main style="max-width:720px;margin:80px auto;padding:24px">
          <h1>Uyarcha is temporarily unavailable</h1>
          <p>Please try again shortly.</p>
        </main>
      </body>
    </html>
  `;

  return new Response(
    context.request.method === "HEAD" ? null : html,
    {
      status: 503,
      headers,
    },
  );
}

export async function homePage(
  context: PagesContext,
): Promise<Response> {
  const method = context.request.method;

  if (method !== "GET" && method !== "HEAD") {
    return new Response(null, {
      status: 405,
      headers: {
        Allow: "GET, HEAD",
      },
    });
  }

  try {
    const [posts, templateResponse, allowAds] =
      await Promise.all([
        readHomePosts(context),
        asset(context, "/_notes-template"),
        adsEnabled(context),
      ]);

    if (!templateResponse.ok) {
      throw new Error("Homepage template unavailable");
    }

    let template = await templateResponse.text();

    if (
      !template.includes("<title>Uyarcha</title>") ||
      !template.includes('<div id="root"></div>')
    ) {
      throw new Error("Invalid homepage template");
    }

    const meta = publicPages["/"];
    const canonical = `${SITE_URL}/`;

    const metadata = [
      `<title data-rh="true">${esc(meta.title)}</title>`,

      `<meta data-rh="true" name="description" content="${esc(meta.description)}">`,

      `<link data-rh="true" rel="canonical" href="${esc(canonical)}">`,

      `<meta data-rh="true" property="og:title" content="${esc(meta.title)}">`,

      `<meta data-rh="true" property="og:description" content="${esc(meta.description)}">`,

      `<meta data-rh="true" property="og:url" content="${esc(canonical)}">`,

      `<meta data-rh="true" property="og:type" content="website">`,

      `<meta data-rh="true" property="og:site_name" content="Uyarcha">`,

      `<meta data-rh="true" property="og:image" content="${SITE_URL}/favicon.jpeg">`,

      `<meta data-rh="true" name="twitter:card" content="summary">`,

      `<meta data-rh="true" name="twitter:title" content="${esc(meta.title)}">`,

      `<meta data-rh="true" name="twitter:description" content="${esc(meta.description)}">`,

      `<meta data-rh="true" name="twitter:image" content="${SITE_URL}/favicon.jpeg">`,
    ].join("\n");

    const body = `
      <header class="border-b border-border">
        <nav
          aria-label="Main navigation"
          class="container flex flex-wrap items-center gap-5 py-4"
        >
          <a class="font-display text-2xl font-bold" href="/">
            Uyarcha
          </a>

          <a href="/">Home</a>
          <a href="/blog/">Blog</a>
          <a href="/jobs/">Jobs</a>
          <a href="/notes/">Notes</a>
          <a href="/certificates/">Certificates</a>
          <a href="/about/">About</a>
          <a href="/contact/">Contact</a>
          <a href="/privacy-policy/">Privacy Policy</a>
        </nav>
      </header>

      <main class="container space-y-12 py-10">
        <h1 class="font-display text-4xl font-bold">
          Uyarcha
        </h1>

        <p class="text-muted-foreground">
          ${esc(meta.description)}
        </p>

        ${section("Featured Articles", posts.featured)}

        ${section("Trending Now", posts.trending)}

        ${section("Latest Updates", posts.latest)}

        ${
          !posts.featured.length &&
          !posts.latest.length &&
          !posts.trending.length
            ? "<p>No published articles are available yet.</p>"
            : ""
        }

        <a
          class="inline-block font-semibold text-accent"
          href="/blog/"
        >
          Browse All Articles
        </a>
      </main>
    `;

    if (!allowAds) {
      template = template.replace(
        /<script\b[^>]*src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js[^"]*"[^>]*>\s*<\/script>/,
        "",
      );
    }

    const adsAccountMeta =
      '<meta name="google-adsense-account" content="ca-pub-8996208740213790">';

    if (!template.includes('name="google-adsense-account"')) {
      template = template.replace(
        "</head>",
        () => `${adsAccountMeta}\n</head>`,
      );
    }

    const homeData = {
      version: 1,
      path: "/",
      featured: posts.featured,
      latest: posts.latest,
      trending: posts.trending,
    };

    const html = template
      .replace(
        "<title>Uyarcha</title>",
        () => metadata,
      )
      .replace(
        '<div id="root"></div>',
        () => `
          <div id="root">${body}</div>

          <script
            id="home-page-data"
            type="application/json"
          >${serializeJson(homeData)}</script>
        `,
      );

    const headers = siteHeaders(
      context.request,
      "text/html; charset=utf-8",
    );

    headers.set("Cache-Control", "no-store");

    return new Response(
      method === "HEAD" ? null : html,
      {
        status: 200,
        headers,
      },
    );
  } catch (error) {
    console.error(
      "[Uyarcha Homepage] Rendering failed:",
      error instanceof Error
        ? error.message
        : "Unknown homepage error",
    );

    return unavailable(context);
  }
}