import {
  articlePath,
  SITE_URL,
  serializeJson,
} from "../../src/lib/seo";

import type { Article } from "../../src/types/post";

import {
  asset,
  escapeMarkup as esc,
  siteHeaders,
  studyRead,
  type PagesContext,
} from "./pages";

import { sanitizeHtml } from "./sanitizeHtml";

import { parseFragment } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";

type Node = DefaultTreeAdapterMap["childNode"];

function plainText(html: string): string {
  const fragment = parseFragment(sanitizeHtml(html));

  function extract(node: Node): string {
    if (node.nodeName === "#text" && "value" in node) {
      return node.value;
    }

    if ("childNodes" in node) {
      return node.childNodes.map(extract).join(" ");
    }

    return "";
  }

  return fragment.childNodes
    .map(extract)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveImage(
  context: PagesContext,
  image?: string,
): string {
  if (!image) return "";

  try {
    const url = image.startsWith("https://")
      ? new URL(image)
      : new URL(
          "/storage/v1/object/public/Image/" +
            image.split("/").map(encodeURIComponent).join("/"),
          context.env.VITE_SUPABASE_URL,
        );

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password
    ) {
      return "";
    }

    return url.href;
  } catch {
    return "";
  }
}

async function adsEnabled(
  context: PagesContext,
): Promise<boolean> {
  try {
    const { data } = await studyRead<
      { ads_enabled: boolean }[]
    >(context.env, "site_settings", {
      select: "ads_enabled",
      id: "eq.1",
      limit: "1",
    });

    return data[0]?.ads_enabled === true;
  } catch {
    return false;
  }
}

export async function renderArticle(
  context: PagesContext,
  post: Article,
): Promise<Response> {
  const templateResponse = await asset(
    context,
    "/_notes-template",
  );

  if (!templateResponse.ok) {
    throw new Error("Article HTML template unavailable");
  }

  let template = await templateResponse.text();

  if (
    !template.includes("<title>Uyarcha</title>") ||
    !template.includes('<div id="root"></div>')
  ) {
    throw new Error("Invalid article HTML template");
  }

  const content = sanitizeHtml(post.content);

  const excerpt =
    plainText(post.seo_description || post.excerpt || "") ||
    plainText(post.content || "");

  const description =
    excerpt.length > 160
      ? excerpt.slice(0, 157).trimEnd() + "..."
      : excerpt;

  const title =
    post.seo_title?.trim() ||
    `${post.title} | Uyarcha`;

  const canonical = new URL(
    articlePath(post.canonicalSlug || post.slug),
    SITE_URL,
  ).href;

  const image = resolveImage(context, post.image);

  const socialImage =
    image || `${SITE_URL}/favicon.jpeg`;

  const language =
    /[\u0d00-\u0d7f]/u.test(post.title)
      ? "ml"
      : "en";

  const published = new Date(
    post.publish_date || post.created_at,
  );

  const publishedAt = Number.isNaN(published.getTime())
    ? undefined
    : published.toISOString();

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description,
    mainEntityOfPage: canonical,
    datePublished: publishedAt,
    inLanguage: language,
    image: image || undefined,

    author: post.author
      ? {
          "@type": "Person",
          name: post.author,
        }
      : undefined,

    publisher: {
      "@type": "Organization",
      name: "Uyarcha",
      url: SITE_URL,
    },
  };

  const metadata = `
    <title data-rh="true">${esc(title)}</title>

    <meta data-rh="true" name="description" content="${esc(description)}">

    <link data-rh="true" rel="canonical" href="${esc(canonical)}">

    <meta data-rh="true" property="og:type" content="article">
    <meta data-rh="true" property="og:site_name" content="Uyarcha">
    <meta data-rh="true" property="og:title" content="${esc(title)}">
    <meta data-rh="true" property="og:description" content="${esc(description)}">
    <meta data-rh="true" property="og:url" content="${esc(canonical)}">
    <meta data-rh="true" property="og:image" content="${esc(socialImage)}">

    ${
      publishedAt
        ? `<meta data-rh="true" property="article:published_time" content="${esc(publishedAt)}">`
        : ""
    }

    <meta data-rh="true" name="twitter:card" content="${image ? "summary_large_image" : "summary"}">
    <meta data-rh="true" name="twitter:title" content="${esc(title)}">
    <meta data-rh="true" name="twitter:description" content="${esc(description)}">
    <meta data-rh="true" name="twitter:image" content="${esc(socialImage)}">

    <script data-rh="true" type="application/ld+json">${serializeJson(structuredData)}</script>
`;

  const body = `
    <header class="border-b border-border bg-card">
      <nav class="container flex flex-wrap items-center gap-6 py-4">
        <a href="/" class="text-2xl font-bold">Uyarcha</a>
        <a href="/">Home</a>
        <a href="/blog/">Blog</a>
        <a href="/jobs/">Jobs</a>
        <a href="/notes/">Notes</a>
        <a href="/certificates/">Certificates</a>
      </nav>
    </header>

    <main class="container max-w-7xl py-8">
      <article lang="${language}" class="max-w-4xl space-y-8">

        <nav aria-label="Breadcrumb">
          <a href="/">Home</a> /
          <a href="/blog/">Blog</a> /
          ${esc(post.title)}
        </nav>

        <header class="space-y-4">
          <p class="text-sm font-semibold">
            ${esc(post.category)}
          </p>

          <h1 class="font-display text-4xl md:text-5xl font-bold">
            ${esc(post.title)}
          </h1>

          ${
            post.author
              ? `<p>${esc(post.author)}</p>`
              : ""
          }

          ${
            publishedAt
              ? `<time datetime="${esc(publishedAt)}">
                  ${esc(published.toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                    timeZone: "UTC",
                  }))}
                </time>`
              : ""
          }
        </header>

        <img
          src="${esc(image || "/placeholder.svg")}"
          alt="${esc(post.title)}"
          class="w-full rounded-2xl object-cover"
          loading="eager"
        >

        <div
          data-article-content
          class="prose prose-lg dark:prose-invert max-w-none"
        >
          ${content}
        </div>

        <p>
          <a href="/blog/">Browse more articles</a>
        </p>

      </article>
    </main>
  `;

  if (!(await adsEnabled(context))) {
    template = template.replace(
      /<script\b[^>]*src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js[^"]*"[^>]*>\s*<\/script>/,
      "",
    );
  }

  const articleData = {
  version: 1,
  path: articlePath(post.slug),
  post: {
    ...post,
    content,
  },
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
        id="article-page-data"
        type="application/json"
      >${serializeJson(articleData)}</script>
    `,
  );

  const headers = siteHeaders(
    context.request,
    "text/html; charset=utf-8",
  );

  headers.set("Cache-Control", "no-store");

  return new Response(
    context.request.method === "HEAD" ? null : html,
    {
      status: 200,
      headers,
    },
  );
}