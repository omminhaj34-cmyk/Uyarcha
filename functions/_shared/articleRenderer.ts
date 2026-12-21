import {
  articlePath,
  authorPath,
  SITE_URL,
  serializeJson,
} from "../../src/lib/seo";
import {
  DEFAULT_ARTICLE_AUTHOR,
  DEFAULT_ARTICLE_AUTHOR_BIO,
  formatDisplayDate,
  isUpdatedAfterPublished,
  resolveArticleAuthor,
} from "../../src/lib/siteConfig";
import {
  buildSupabaseSrcSet,
  imageAltFallback,
} from "../../src/lib/imageUtils";

import type { Article } from "../../src/types/post";

import {
  asset,
  escapeMarkup as esc,
  siteHeaders,
  studyRead,
  type PagesContext,
} from "./pages";

import { sanitizeHtml } from "./sanitizeHtml";
import { demoteTopLevelHeadings } from "../../shared/demoteHeading";
import { wrapSsrPage } from "./siteLayout";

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

  const content = demoteTopLevelHeadings(sanitizeHtml(post.content));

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

  const modified = new Date(
    post.updated_at || post.publish_date || post.created_at,
  );
  const modifiedAt = Number.isNaN(modified.getTime())
    ? publishedAt
    : modified.toISOString();

  const resolvedAuthor = resolveArticleAuthor(
    post,
    DEFAULT_ARTICLE_AUTHOR,
    DEFAULT_ARTICLE_AUTHOR_BIO,
  );
  const authorName = resolvedAuthor.name;
  const resolvedAuthorSlug = resolvedAuthor.slug;
  const resolvedAuthorPath = authorPath(resolvedAuthorSlug);
  const resolvedAuthorUrl = new URL(resolvedAuthorPath, SITE_URL).href;
  const hasUpdatedDate = Boolean(publishedAt && isUpdatedAfterPublished(published, post.updated_at));

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description,
    mainEntityOfPage: canonical,
    datePublished: publishedAt,
    dateModified: modifiedAt,
    inLanguage: language,
    image: image || undefined,

    author: {
      "@type": "Person",
      name: authorName,
      url: resolvedAuthorUrl,
    },

    publisher: {
      "@type": "Organization",
      name: "Uyarcha",
      url: SITE_URL,
    },
  };

  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${SITE_URL}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Blog",
        item: `${SITE_URL}/blog/`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: post.title,
        item: canonical,
      },
    ],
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
    ${
      modifiedAt
        ? `<meta data-rh="true" property="article:modified_time" content="${esc(modifiedAt)}">`
        : ""
    }

    <meta data-rh="true" name="twitter:card" content="${image ? "summary_large_image" : "summary"}">
    <meta data-rh="true" name="twitter:title" content="${esc(title)}">
    <meta data-rh="true" name="twitter:description" content="${esc(description)}">
    <meta data-rh="true" name="twitter:image" content="${esc(socialImage)}">

    <script data-rh="true" type="application/ld+json">${serializeJson(structuredData)}</script>
    <script data-rh="true" type="application/ld+json">${serializeJson(breadcrumbData)}</script>
`;

  const mainContent = `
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

          <p><a class="font-medium hover:text-accent hover:underline" href="${esc(resolvedAuthorPath)}">${esc(authorName)}</a></p>

          ${
            publishedAt
              ? `<p class="text-sm text-muted-foreground"><time datetime="${esc(publishedAt)}">${esc(
                  formatDisplayDate(published, "long"),
                )}</time>${
                  hasUpdatedDate && modifiedAt
                    ? ` · <time datetime="${esc(modifiedAt)}">Updated ${esc(
                        formatDisplayDate(modified, "long"),
                      )}</time>`
                    : ""
                }</p>`
              : ""
          }
        </header>

        <img
          src="${esc(image || "/placeholder.svg")}"
          ${image && buildSupabaseSrcSet(image, [400, 800, 1200], "cover") ? `srcset="${esc(buildSupabaseSrcSet(image, [400, 800, 1200], "cover"))}" sizes="(max-width: 1024px) 100vw, 66vw"` : ""}
          width="1200"
          height="675"
          alt="${esc(imageAltFallback(post.title, "Article cover image"))}"
          class="w-full rounded-2xl object-cover"
          loading="eager"
          decoding="async"
        >

        <div
          data-article-content
          class="prose prose-lg dark:prose-invert max-w-none"
        >
          ${content}
        </div>

        <aside aria-label="About the author" class="rounded-2xl border border-border bg-card p-6 space-y-1.5">
          <p class="font-display text-lg font-bold">
            <a class="hover:text-accent hover:underline" href="${esc(resolvedAuthorPath)}">${esc(authorName)}</a>
          </p>
          <p class="text-sm text-muted-foreground">${esc(resolvedAuthor.bio)}</p>
          <p><a class="text-xs font-semibold text-accent hover:underline" href="${esc(resolvedAuthorPath)}">View author profile</a></p>
        </aside>

        <p>
          <a href="/blog/">Browse more articles</a>
        </p>

      </article>
  `;

  const body = wrapSsrPage("/blog/", mainContent, "container max-w-7xl py-8");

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