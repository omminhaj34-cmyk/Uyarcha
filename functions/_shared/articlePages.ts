import {
  siteHeaders,
  type PagesContext,
} from "./pages";

import { readPublicArticle } from "./postQueries";
import { renderArticle } from "./articleRenderer";
import { wrapSsrPage } from "./siteLayout";
import { articlePath } from "../../src/lib/seo";

async function unavailable(
  context: PagesContext,
  status: 404 | 503,
): Promise<Response> {
  const headers = siteHeaders(
    context.request,
    "text/html; charset=utf-8",
    true,
  );

  headers.set("Cache-Control", "no-store");

  if (status === 503) {
    headers.set("Retry-After", "60");
  }

  const title =
    status === 404
      ? "Article not found"
      : "Article temporarily unavailable";

  const message =
    status === 404
      ? "This article is no longer available."
      : "Please try again shortly.";

  const body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, follow">
  <title>${title} | Uyarcha</title>
</head>
<body style="font-family:system-ui;margin:0">
  ${wrapSsrPage(
    "/blog/",
    `<h1>${title}</h1>
    <p>${message}</p>
    <p><a href="/">Return to Home</a> · <a href="/blog/">Browse Blog</a> · <a href="/jobs/">Browse Jobs</a></p>`,
    "container max-w-4xl space-y-4 py-16",
  )}
</body>
</html>`;

  return new Response(
    context.request.method === "HEAD" ? null : body,
    { status, headers },
  );
}

export async function publicArticlePage(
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

  const match = url.pathname.match(
    /^\/article\/([^/]+)\/?$/,
  );

  if (!match) {
    return unavailable(context, 404);
  }

  let slug: string;

  try {
    slug = decodeURIComponent(match[1]);
  } catch {
    return unavailable(context, 404);
  }

  const invalidSlug = Array.from(slug).some(char => {
    const code = char.charCodeAt(0);

    return (
      code < 32 ||
      code === 127 ||
      char === "/" ||
      char === "\\"
    );
  });

  if (
    !slug ||
    slug === "." ||
    slug === ".." ||
    invalidSlug
  ) {
    return unavailable(context, 404);
  }

  try {
    const post = await readPublicArticle(
      context,
      slug,
    );

    if (!post) {
      return unavailable(context, 404);
    }

    const canonicalPath = articlePath(post.slug);

    if (url.pathname !== canonicalPath) {
      const headers = siteHeaders(
        context.request,
        "text/plain; charset=utf-8",
      );

      headers.set(
        "Location",
        canonicalPath + url.search,
      );

      headers.set("Cache-Control", "no-store");

      return new Response(null, {
        status: 301,
        headers,
      });
    }

    return await renderArticle(context, post);

  } catch {
    return unavailable(context, 503);
  }
}