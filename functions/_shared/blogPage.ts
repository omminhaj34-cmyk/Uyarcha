import {
  articlePath,
  publicPages,
  serializeJson,
  SITE_URL,
} from "../../src/lib/seo";

import {
  asset,
  escapeMarkup as esc,
  siteHeaders,
  studyRead,
  type PagesContext,
} from "./pages";

import {
  readBlogPosts,
  type BlogFilters,
} from "./postQueries";

import type { Article } from "../../src/types/post";

function renderCards(posts: Article[]): string {
  return posts.map((post) => `
    <article class="rounded-xl border border-border bg-card p-6">

      <p class="text-sm font-semibold text-accent">
        ${esc(post.category)}
      </p>

      <h2 class="mt-3 font-display text-2xl font-bold">
        <a href="${esc(articlePath(post.slug))}">
          ${esc(post.title)}
        </a>
      </h2>

      <p class="mt-4 text-muted-foreground">
        ${esc(post.excerpt)}
      </p>

      <a
        class="mt-5 inline-block font-semibold text-accent"
        href="${esc(articlePath(post.slug))}"
      >
        Read Article
      </a>

    </article>
  `).join("");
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

        <title>Blog temporarily unavailable | Uyarcha</title>
      </head>

      <body>
        <main style="max-width:720px;margin:80px auto;padding:24px">
          <h1>Blog temporarily unavailable</h1>

          <p>Please try again shortly.</p>

          <a href="/">Return to Uyarcha</a>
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

export async function blogPage(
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

  const url = new URL(context.request.url);

  // Normalize the blog URL
  if (url.pathname === "/blog") {
    const headers = siteHeaders(
      context.request,
      "text/plain; charset=utf-8",
    );

    headers.set(
      "Location",
      `/blog/${url.search}`,
    );

    headers.set("Cache-Control", "no-store");

    return new Response(null, {
      status: 301,
      headers,
    });
  }

  const filters: BlogFilters = {
    category: url.searchParams.get("category") || null,
    tag: url.searchParams.get("tag") || null,
    search: url.searchParams.get("search") || null,
  };

  // Limit unusually large filter inputs
  if (
    (filters.category?.length ?? 0) > 150 ||
    (filters.tag?.length ?? 0) > 150 ||
    (filters.search?.length ?? 0) > 300
  ) {
    const headers = siteHeaders(
      context.request,
      "text/plain; charset=utf-8",
      true,
    );

    headers.set("Cache-Control", "no-store");

    return new Response(
      method === "HEAD" ? null : "Invalid blog filters",
      {
        status: 400,
        headers,
      },
    );
  }

  const isFiltered = Boolean(
    filters.category ||
    filters.tag ||
    filters.search,
  );

  try {
    const [posts, templateResponse, allowAds] =
      await Promise.all([
        readBlogPosts(context, filters),
        asset(context, "/_notes-template"),
        adsEnabled(context),
      ]);

    if (!templateResponse.ok) {
      throw new Error("Blog template unavailable");
    }

    let template = await templateResponse.text();

    if (
      !template.includes("<title>Uyarcha</title>") ||
      !template.includes('<div id="root"></div>')
    ) {
      throw new Error("Invalid blog HTML template");
    }

    const meta = publicPages["/blog/"];

    const canonical = `${SITE_URL}/blog/`;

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

      isFiltered
        ? '<meta name="robots" content="noindex, follow">'
        : "",
    ].join("\n");

    const heading =
      filters.category ||
      (filters.search ? "Search results" : "The Feed");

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

      <main class="container space-y-10 py-10">

        <nav aria-label="Breadcrumb">
          <a href="/">Home</a> / Blog Feed
        </nav>

        <h1 class="font-display text-4xl font-bold">
          ${esc(heading)}
        </h1>

        <p class="text-muted-foreground">
          ${esc(meta.description)}
        </p>

        <form
          action="/blog/"
          method="GET"
          class="flex flex-wrap gap-3"
        >
          <input
            type="search"
            name="search"
            aria-label="Search articles"
            placeholder="Search articles..."
            value="${esc(filters.search)}"
            maxlength="300"
            class="rounded-lg border border-border bg-card px-4 py-3"
          >

          ${
            filters.category
              ? `<input type="hidden" name="category" value="${esc(filters.category)}">`
              : ""
          }

          ${
            filters.tag
              ? `<input type="hidden" name="tag" value="${esc(filters.tag)}">`
              : ""
          }

          <button
            type="submit"
            class="rounded-lg bg-accent px-5 py-3 text-accent-foreground"
          >
            Search
          </button>
        </form>

        <a href="/blog/" class="font-semibold text-accent">
          All Stories
        </a>

        ${
          posts.length
            ? `
              <section
                aria-label="Published articles"
                class="grid gap-6"
              >
                ${renderCards(posts)}
              </section>
            `
            : `
              <section class="rounded-xl border border-border p-10">
                <h2 class="text-2xl font-bold">
                  No matches found
                </h2>

                <p>Please try another search or category.</p>
              </section>
            `
        }

      </main>
    `;

    // Remove advertisements from filtered or empty results
    if (!allowAds || isFiltered || posts.length === 0) {
      template = template.replace(
        /<script\b[^>]*src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js[^"]*"[^>]*>\s*<\/script>/g,
        "",
      );
    }

    const blogData = {
      version: 1,
      path: "/blog/",
      filters,
      posts,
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
            id="blog-page-data"
            type="application/json"
          >${serializeJson(blogData)}</script>
        `,
      );

    const headers = siteHeaders(
      context.request,
      "text/html; charset=utf-8",
      isFiltered,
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
      "[Uyarcha Blog] Rendering failed:",
      error instanceof Error
        ? error.message
        : "Unknown blog error",
    );

    return unavailable(context);
  }
}