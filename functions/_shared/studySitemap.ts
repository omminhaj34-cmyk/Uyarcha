import {
  SITE_URL,
  publicPages,
  articlePath,
} from "../../src/lib/seo";

import {
  escapeMarkup,
  siteHeaders,
  studyRead,
  type PagesContext,
} from "./pages";

import { readSitemapPosts } from "./postQueries";

const batchSize = 1000;

const xmlDeclaration =
  '<?xml version="1.0" encoding="UTF-8"?>';

const sitemapNamespace =
  'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

type StudyIndexRow = {
  path: string;
  updated_at: string;
};

// Generate an XML response
function response(
  context: PagesContext,
  xml: string,
  status = 200,
) {
  const headers = siteHeaders(
    context.request,
    "application/xml; charset=utf-8",
    status >= 400,
  );

  headers.set("Cache-Control", "no-store");

  if (status === 503) {
    headers.set("Retry-After", "60");
  }

  return new Response(
    context.request.method === "HEAD"
      ? null
      : xml,
    { headers, status },
  );
}

// Generate a URL sitemap
function urlset(urls: string) {
  return `${xmlDeclaration}
<urlset ${sitemapNamespace}>
${urls}
</urlset>
`;
}

// Generate an individual URL entry
function urlNode(
  path: string,
  updatedAt?: string,
) {
  const url = new URL(path, SITE_URL);

  if (url.origin !== SITE_URL) {
    throw new Error("Invalid sitemap URL origin.");
  }

  const date = updatedAt
    ? new Date(updatedAt)
    : null;

  const lastmod =
    date && Number.isFinite(date.getTime())
      ? `<lastmod>${date.toISOString()}</lastmod>`
      : "";

  return `  <url><loc>${escapeMarkup(
    url.href,
  )}</loc>${lastmod}</url>`;
}

// Read current notes & certificates indexing settings
async function readSitemapSettings(
  context: PagesContext,
): Promise<{ notesEnabled: boolean; certificatesVisible: boolean }> {
  try {
    const { data } = await studyRead<
      Array<{ notes_index_enabled?: boolean; certificates_visible?: boolean }>
    >(
      context.env,
      "site_settings",
      {
        select: "notes_index_enabled,certificates_visible",
        id: "eq.1",
        limit: "1",
      },
    );

    return {
      notesEnabled: data[0]?.notes_index_enabled !== false,
      certificatesVisible: data[0]?.certificates_visible !== false,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes("42703")) {
      const { data } = await studyRead<Array<{ notes_index_enabled?: boolean }>>(
        context.env,
        "site_settings",
        {
          select: "notes_index_enabled",
          id: "eq.1",
          limit: "1",
        },
      );
      return {
        notesEnabled: data[0]?.notes_index_enabled !== false,
        certificatesVisible: true,
      };
    }
    throw error;
  }
}

// Read live notes
function liveRows(
  context: PagesContext,
  offset = 0,
) {
  return studyRead<StudyIndexRow[]>(
    context.env,
    "study_index",
    {
      select: "path,updated_at",
      order: "path",
      offset: String(offset),
      limit: String(batchSize),
    },
    true,
  );
}

// Generate notes sitemap entries
function nodes(rows: StudyIndexRow[]) {
  return rows
    .map((item) =>
      urlNode(item.path, item.updated_at),
    )
    .join("\n");
}

// Main dynamic sitemap
export async function combinedSitemap(
  context: PagesContext,
) {
  try {
    const [posts, { notesEnabled: enabled, certificatesVisible }] = await Promise.all([
      readSitemapPosts(context),
      readSitemapSettings(context),
    ]);

    const corePaths = Object.keys(publicPages)
      .filter(
        (path) =>
          (path !== "/notes/" || enabled) &&
          (path !== "/certificates/" || certificatesVisible),
      );

    const lastmodByPath = new Map<string, string | undefined>();
    const articlePaths = posts.map((post) => {
      if (
        !post.slug ||
        post.slug === "." ||
        post.slug === ".." ||
        /[/\\]/.test(post.slug) ||
        [...post.slug].some((character) => {
          const code = character.charCodeAt(0);
          return code <= 0x1f || code === 0x7f;
        })
      ) {
        throw new Error("Invalid article slug.");
      }

      const path = articlePath(post.slug);
      const lastmod = post.updated_at || post.publish_date || undefined;
      if (lastmod) {
        lastmodByPath.set(path, lastmod);
      }
      return path;
    });

    const paths = [
      ...new Set([
        ...corePaths,
        ...articlePaths,
      ]),
    ];

    const mainNodes = paths
      .map((path) => urlNode(path, lastmodByPath.get(path)))
      .join("\n");

    if (paths.length > 50000) {
      throw new Error(
        "Main sitemap requires pagination.",
      );
    }

    const mainOnly =
      new URL(context.request.url)
        .searchParams.get("static") === "1";

    if (!enabled || mainOnly) {
      return response(
        context,
        urlset(mainNodes),
      );
    }

    const indexed = await liveRows(context);

    if (!Number.isFinite(indexed.count)) {
      throw new Error(
        "Unable to determine notes sitemap size.",
      );
    }

    const pageCount = Math.ceil(
      indexed.count / batchSize,
    );

    if (
      pageCount <= 1 &&
      paths.length + indexed.data.length <= 50000
    ) {
      return response(
        context,
        urlset(
          [
            mainNodes,
            nodes(indexed.data),
          ].filter(Boolean).join("\n"),
        ),
      );
    }

    const pages = [
      "/sitemap.xml?static=1",
      ...Array.from(
        { length: pageCount },
        (_, index) =>
          `/notes-sitemap.xml?page=${index + 1}`,
      ),
    ];

    if (pageCount > 10000) {
      throw new Error(
        "Notes sitemap page limit exceeded.",
      );
    }

    const sitemapNodes = pages
      .map(
        (path) =>
          `  <sitemap><loc>${escapeMarkup(
            SITE_URL + path,
          )}</loc></sitemap>`,
      )
      .join("\n");

    return response(
      context,
      `${xmlDeclaration}
<sitemapindex ${sitemapNamespace}>
${sitemapNodes}
</sitemapindex>
`,
    );
  } catch (error) {
    console.error(
      "[Uyarcha Sitemap] Rendering failed:",
      error,
    );

    return response(
      context,
      urlset(""),
      503,
    );
  }
}

// Paginated notes sitemap
export async function notesSitemap(
  context: PagesContext,
) {
  const page = Number(
    new URL(context.request.url)
      .searchParams.get("page") || "1",
  );

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 10000
  ) {
    return response(
      context,
      urlset(""),
      404,
    );
  }

  try {
    const { notesEnabled: enabled } = await readSitemapSettings(context);
    if (!enabled) {
      return response(
        context,
        urlset(""),
        404,
      );
    }

    const indexed = await liveRows(
      context,
      (page - 1) * batchSize,
    );

    return response(
      context,
      urlset(nodes(indexed.data)),
      page > 1 && !indexed.data.length
        ? 404
        : 200,
    );
  } catch (error) {
    console.error(
      "[Uyarcha Notes Sitemap] Rendering failed:",
      error,
    );

    return response(
      context,
      urlset(""),
      503,
    );
  }
}