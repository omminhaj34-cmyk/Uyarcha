import { articlePath, authorPath, SITE_URL } from "../../src/lib/seo";
import { authorSlug } from "../../src/lib/siteConfig";
import { escapeMarkup as esc, siteHeaders, type PagesContext } from "./pages";
import { readPublicAuthorAndPosts } from "./postQueries";
import { renderPublicPage } from "./notesPage";

export async function publicAuthorPage(context: PagesContext): Promise<Response> {
  if (!["GET", "HEAD"].includes(context.request.method)) {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  const url = new URL(context.request.url);
  const match = url.pathname.match(/^\/author\/([^/]+)\/?$/);

  const unavailable = (status: 404 | 503) => {
    const title = status === 404 ? "Author not found" : "Author profile temporarily unavailable";
    return renderPublicPage(context, {
      status,
      title: `${title} | Uyarcha`,
      description: title,
      path: "/blog/",
      noIndex: true,
      ads: false,
      content: `<h1 class="font-display text-3xl font-bold">${title}</h1><p><a class="underline" href="/">Home</a> · <a class="underline" href="/blog/">Browse Blog</a> · <a class="underline" href="/jobs/">Explore Jobs</a></p>`,
    });
  };

  if (!match) return unavailable(404);

  let rawSlug = "";
  try {
    rawSlug = decodeURIComponent(match[1]);
  } catch {
    return unavailable(404);
  }

  const slug = authorSlug(rawSlug);
  const canonicalPath = authorPath(slug);

  if (url.pathname !== canonicalPath) {
    const headers = siteHeaders(context.request, "text/plain; charset=utf-8");
    headers.set("Location", canonicalPath + url.search);
    headers.set("Cache-Control", "no-store");
    return new Response(null, { status: 301, headers });
  }

  try {
    const { author, posts } = await readPublicAuthorAndPosts(context, slug);
    if (!author) return unavailable(404);

    const crumbs = [
      { label: "Home", path: "/" },
      { label: "Blog", path: "/blog/" },
      { label: author.name, path: canonicalPath },
    ];

    const cards = posts.length
      ? `<div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">${posts
          .map(
            (post) => `<article class="rounded-xl border border-border bg-card p-5 space-y-2">
              <p class="text-xs font-semibold text-accent">${esc(post.category)}</p>
              <h3 class="font-display text-lg font-bold"><a href="${esc(articlePath(post.slug))}">${esc(post.title)}</a></h3>
              <p class="text-sm text-muted-foreground">${esc(post.excerpt)}</p>
            </article>`,
          )
          .join("")}</div>`
      : "<p>No published articles yet.</p>";

    return renderPublicPage(context, {
      title: `${author.name} | Uyarcha`,
      description: author.bio,
      path: canonicalPath,
      crumbs,
      ads: false,
      structured: [
        {
          "@context": "https://schema.org",
          "@type": "ProfilePage",
          mainEntity: {
            "@type": "Person",
            name: author.name,
            description: author.bio,
            url: new URL(canonicalPath, SITE_URL).href,
          },
        },
      ],
      content: `<section class="rounded-2xl border border-border bg-card p-6 space-y-2">
        <h1 class="font-display text-3xl sm:text-4xl font-bold">${esc(author.name)}</h1>
        ${author.role ? `<p class="text-sm font-semibold text-accent">${esc(author.role)}</p>` : ""}
        <p class="text-muted-foreground leading-relaxed">${esc(author.bio)}</p>
      </section>
      <section class="space-y-4">
        <h2 class="font-display text-2xl font-bold">Articles by ${esc(author.name)} (${posts.length})</h2>
        ${cards}
      </section>`,
    });
  } catch {
    return unavailable(503);
  }
}
