import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

const mocks = vi.hoisted(() => ({
  studyRead: vi.fn(),
}));

vi.mock("../../functions/_shared/pages", async () => {
  const actual = await vi.importActual<
    typeof import("../../functions/_shared/pages")
  >("../../functions/_shared/pages");

  return {
    ...actual,
    studyRead: mocks.studyRead,
  };
});

import {
  combinedSitemap,
  notesSitemap,
} from "../../functions/_shared/studySitemap";

import {
  readSitemapPosts,
} from "../../functions/_shared/postQueries";

import type {
  PagesContext,
} from "../../functions/_shared/pages";

import {
  SITE_URL,
  articlePath,
  preferredArticleSlugs,
} from "@/lib/seo";

const NOW = "2026-12-17T10:00:00.000Z";
const PAST = "2026-12-01T10:00:00.000Z";
const FUTURE = "2027-01-01T10:00:00.000Z";

interface TestPost {
  id: string;
  slug: string;
  title: string;
  status: string;
  deleted: boolean | null;
  publish_date: string;
  updated_at?: string | null;
}

interface TestNote {
  path: string;
  updated_at: string;
}

function makePost(
  overrides: Partial<TestPost> = {}
): TestPost {
  return {
    id: "article-1",
    slug: "python-programming-guide",
    title: "Python Programming Guide",
    status: "published",
    deleted: false,
    publish_date: PAST,
    ...overrides,
  };
}

function makeNote(index: number): TestNote {
  return {
    path: `/notes/test-note-${index}/`,
    updated_at: PAST,
  };
}

function context(
  path = "/sitemap.xml",
  method = "GET"
): PagesContext {
  return {
    request: new Request(
      `${SITE_URL}${path}`,
      { method }
    ),
    env: {
      ASSETS: {
        fetch: vi.fn(async () =>
          new Response("Unexpected asset request", {
            status: 500,
          })
        ),
      },
    },
  } as unknown as PagesContext;
}

function parseXml(xml: string) {
  const document = new DOMParser()
    .parseFromString(
      xml,
      "application/xml"
    );

  expect(
    document.querySelector("parsererror")
  ).toBeNull();

  return document;
}

function locations(xml: string): string[] {
  return Array.from(
    parseXml(xml).getElementsByTagName("loc")
  ).map((node) => node.textContent || "");
}

function articleUrl(slug: string) {
  return `${SITE_URL}${articlePath(slug)}`;
}

let posts: TestPost[];
let notes: TestNote[];
let notesEnabled: boolean;
let certificatesVisible: boolean;

beforeEach(() => {
  vi.resetAllMocks();

  vi.useFakeTimers({
    toFake: ["Date"],
  });

  vi.setSystemTime(new Date(NOW));

  posts = [makePost()];
  notes = [makeNote(1)];
  notesEnabled = true;
  certificatesVisible = true;

  mocks.studyRead.mockImplementation(
    async (
      _env: unknown,
      table: string,
      params: Record<string, string>
    ) => {
      if (table === "site_settings") {
        return {
          data: [
            {
              notes_index_enabled: notesEnabled,
              certificates_visible: certificatesVisible,
            },
          ],
          count: 1,
        };
      }

      if (table === "posts") {
        const allowedStatuses =
          params.status
            ?.replace(/^in\.\(/, "")
            .replace(/\)$/, "")
            .split(",") || [];

        const cutoff =
          params.publish_date?.replace(
            /^lte\./,
            ""
          );

        const filtered = posts.filter(
          (post) => {
            const statusAllowed =
              allowedStatuses.includes(
                post.status
              );

            const deletionAllowed =
              params.or ===
                "(deleted.is.null,deleted.is.false)"
                ? post.deleted !== true
                : true;

            const dateAllowed =
              cutoff
                ? new Date(post.publish_date)
                    .getTime() <=
                  new Date(cutoff).getTime()
                : true;

            return (
              statusAllowed &&
              deletionAllowed &&
              dateAllowed
            );
          }
        );

        const offset = Number(
          params.offset || 0
        );

        const limit = Number(
          params.limit || 500
        );

        return {
          data: filtered
            .slice()
            .sort((a, b) =>
              a.id.localeCompare(b.id)
            )
            .slice(offset, offset + limit),
          count: filtered.length,
        };
      }

      if (table === "study_index") {
        const offset = Number(
          params.offset || 0
        );

        const limit = Number(
          params.limit || 1000
        );

        return {
          data: notes.slice(
            offset,
            offset + limit
          ),
          count: notes.length,
        };
      }

      throw new Error(
        `Unexpected table: ${table}`
      );
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Dynamic article sitemap", () => {
  it("returns a valid XML sitemap", async () => {
    const response = await combinedSitemap(
      context()
    );

    expect(response.status).toBe(200);

    expect(
      response.headers.get("Content-Type")
    ).toContain("application/xml");

    const xml = await response.text();

    expect(
      parseXml(xml).documentElement.localName
    ).toBe("urlset");
  });

  it("includes the homepage", async () => {
    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).toContain(`${SITE_URL}/`);
  });

  it("includes currently published articles", async () => {
    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).toContain(
      articleUrl(posts[0].slug)
    );
  });

  it("includes newly published articles on the next request", async () => {
    const first = await combinedSitemap(
      context()
    );

    expect(
      locations(await first.text())
    ).not.toContain(
      articleUrl("new-python-article")
    );

    posts.push(
      makePost({
        id: "article-2",
        slug: "new-python-article",
        title: "New Python Article",
      })
    );

    const second = await combinedSitemap(
      context()
    );

    expect(
      locations(await second.text())
    ).toContain(
      articleUrl("new-python-article")
    );
  });

  it("removes deleted articles on the next request", async () => {
    const first = await combinedSitemap(
      context()
    );

    expect(
      locations(await first.text())
    ).toContain(
      articleUrl(posts[0].slug)
    );

    posts[0].deleted = true;

    const second = await combinedSitemap(
      context()
    );

    expect(
      locations(await second.text())
    ).not.toContain(
      articleUrl(posts[0].slug)
    );
  });

  it("excludes draft articles", async () => {
    posts[0].status = "draft";

    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).not.toContain(
      articleUrl(posts[0].slug)
    );
  });

  it("excludes future scheduled articles", async () => {
    posts[0].status = "scheduled";
    posts[0].publish_date = FUTURE;

    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).not.toContain(
      articleUrl(posts[0].slug)
    );
  });

  it("includes scheduled articles when publication is due", async () => {
    posts[0].status = "scheduled";
    posts[0].publish_date = PAST;

    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).toContain(
      articleUrl(posts[0].slug)
    );
  });

  it("excludes published articles with future dates", async () => {
    posts[0].publish_date = FUTURE;

    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).not.toContain(
      articleUrl(posts[0].slug)
    );
  });

  it("includes legacy articles with null deletion status", async () => {
    posts[0].deleted = null;

    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).toContain(
      articleUrl(posts[0].slug)
    );
  });

  it("requests only eligible public articles", async () => {
    await readSitemapPosts(context());

    expect(
      mocks.studyRead
    ).toHaveBeenCalledWith(
      expect.anything(),
      "posts",
      expect.objectContaining({
        status: "in.(published,scheduled)",
        or: "(deleted.is.null,deleted.is.false)",
        publish_date: `lte.${NOW}`,
        select: "id,slug,title,publish_date,updated_at",
        order: "id.asc",
        limit: "500",
        offset: "0",
      })
    );
  });

  it("reads more than 500 articles", async () => {
    posts = Array.from(
      { length: 525 },
      (_, index) =>
        makePost({
          id: `article-${String(index).padStart(4, "0")}`,
          slug: `test-article-${index}`,
        })
    );

    const result = await readSitemapPosts(
      context()
    );

    expect(result).toHaveLength(525);

    expect(
      mocks.studyRead
    ).toHaveBeenCalledWith(
      expect.anything(),
      "posts",
      expect.objectContaining({
        offset: "500",
        limit: "500",
      })
    );
  });

  it("removes duplicate article URLs", async () => {
    posts.push(
      makePost({
        id: "article-2",
      })
    );

    const response = await combinedSitemap(
      context()
    );

    const urls = locations(
      await response.text()
    );

    expect(
      urls.filter(
        (url) =>
          url === articleUrl(posts[0].slug)
      )
    ).toHaveLength(1);
  });

  it("uses the preferred canonical for matching duplicate titles", async () => {
    const [original, preferred] =
      Object.entries(preferredArticleSlugs)[0];

    posts = [
      makePost({
        id: "article-1",
        slug: original,
        title: "Matching Article",
      }),
      makePost({
        id: "article-2",
        slug: preferred,
        title: "Matching Article",
      }),
    ];

    const response = await combinedSitemap(
      context()
    );

    const urls = locations(
      await response.text()
    );

    expect(urls).not.toContain(
      articleUrl(original)
    );

    expect(urls).toContain(
      articleUrl(preferred)
    );
  });

  it("preserves original URLs when preferred articles are missing", async () => {
    const [original] =
      Object.entries(preferredArticleSlugs)[0];

    posts = [
      makePost({
        slug: original,
      }),
    ];

    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).toContain(articleUrl(original));
  });

  it("preserves both URLs when canonical titles differ", async () => {
    const [original, preferred] =
      Object.entries(preferredArticleSlugs)[0];

    posts = [
      makePost({
        id: "article-1",
        slug: original,
        title: "Original Article",
      }),
      makePost({
        id: "article-2",
        slug: preferred,
        title: "Different Article",
      }),
    ];

    const response = await combinedSitemap(
      context()
    );

    const urls = locations(
      await response.text()
    );

    expect(urls).toContain(
      articleUrl(original)
    );

    expect(urls).toContain(
      articleUrl(preferred)
    );
  });

  it("uses article updated_at for lastmod, omits static lastmod, and excludes hidden/noindex routes", async () => {
    const UPDATED = "2026-12-16T08:30:00.000Z";
    posts = [makePost({ updated_at: UPDATED })];
    certificatesVisible = false;
    notesEnabled = false;

    const response = await combinedSitemap(context());
    const xml = await response.text();
    const doc = parseXml(xml);
    const urls = Array.from(doc.getElementsByTagName("url"));

    const homeNode = urls.find((node) => node.getElementsByTagName("loc")[0]?.textContent === `${SITE_URL}/`);
    expect(homeNode).toBeDefined();
    expect(homeNode?.getElementsByTagName("lastmod")).toHaveLength(0);

    const articleNode = urls.find(
      (node) => node.getElementsByTagName("loc")[0]?.textContent === articleUrl(posts[0].slug),
    );
    expect(articleNode?.getElementsByTagName("lastmod")[0]?.textContent).toBe(UPDATED);

    const allLocs = urls.map((node) => node.getElementsByTagName("loc")[0]?.textContent);
    expect(allLocs).not.toContain(`${SITE_URL}/certificates/`);
    expect(allLocs).not.toContain(`${SITE_URL}/notes/`);
  });

  it("excludes admin routes from normal sitemap output", async () => {
    const response = await combinedSitemap(
      context()
    );

    const urls = locations(
      await response.text()
    );

    expect(
      urls.some((url) =>
        new URL(url).pathname.startsWith(
          "/admin"
        )
      )
    ).toBe(false);
  });

  it("rejects invalid article slugs", async () => {
    posts[0].slug = "../admin";

    const response = await combinedSitemap(
      context()
    );

    expect(response.status).toBe(503);
  });

  it("prevents sitemap response caching", async () => {
    const response = await combinedSitemap(
      context()
    );

    expect(
      response.headers.get("Cache-Control")
    ).toBe("no-store");
  });

  it("returns headers without a body for HEAD", async () => {
    const response = await combinedSitemap(
      context("/sitemap.xml", "HEAD")
    );

    expect(response.status).toBe(200);

    expect(
      response.headers.get("Content-Type")
    ).toContain("application/xml");

    expect(await response.text()).toBe("");
  });

  it("returns 503 when the database is unavailable", async () => {
    mocks.studyRead.mockRejectedValue(
      new Error("Database unavailable")
    );

    const response = await combinedSitemap(
      context()
    );

    expect(response.status).toBe(503);

    expect(
      response.headers.get("Retry-After")
    ).toBe("60");

    expect(
      response.headers.get("Cache-Control")
    ).toBe("no-store");

    expect(
      locations(await response.text())
    ).toHaveLength(0);
  });
});

describe("Dynamic notes sitemap integration", () => {
  it("includes indexed notes in the main sitemap", async () => {
    const response = await combinedSitemap(
      context()
    );

    expect(
      locations(await response.text())
    ).toContain(
      `${SITE_URL}${notes[0].path}`
    );
  });

  it("excludes notes when indexing is disabled", async () => {
    notesEnabled = false;

    const response = await combinedSitemap(
      context()
    );

    const urls = locations(
      await response.text()
    );

    expect(urls).not.toContain(
      `${SITE_URL}/notes/`
    );

    expect(urls).not.toContain(
      `${SITE_URL}${notes[0].path}`
    );

    expect(urls).toContain(
      articleUrl(posts[0].slug)
    );
  });

  it("returns only core and article URLs in main-only mode", async () => {
    const response = await combinedSitemap(
      context("/sitemap.xml?static=1")
    );

    const urls = locations(
      await response.text()
    );

    expect(urls).toContain(
      articleUrl(posts[0].slug)
    );

    expect(urls).not.toContain(
      `${SITE_URL}${notes[0].path}`
    );

    expect(
      mocks.studyRead.mock.calls.some(
        (call) => call[1] === "study_index"
      )
    ).toBe(false);
  });

  it("returns a sitemap index for more than 1000 notes", async () => {
    notes = Array.from(
      { length: 1001 },
      (_, index) => makeNote(index + 1)
    );

    const response = await combinedSitemap(
      context()
    );

    const xml = await response.text();

    expect(response.status).toBe(200);

    expect(
      parseXml(xml).documentElement.localName
    ).toBe("sitemapindex");

    expect(locations(xml)).toEqual([
      `${SITE_URL}/sitemap.xml?static=1`,
      `${SITE_URL}/notes-sitemap.xml?page=1`,
      `${SITE_URL}/notes-sitemap.xml?page=2`,
    ]);
  });

  it("returns the second notes sitemap page", async () => {
    notes = Array.from(
      { length: 1001 },
      (_, index) => makeNote(index + 1)
    );

    const response = await notesSitemap(
      context("/notes-sitemap.xml?page=2")
    );

    expect(response.status).toBe(200);

    expect(
      locations(await response.text())
    ).toEqual([
      `${SITE_URL}${notes[1000].path}`,
    ]);

    expect(
      mocks.studyRead
    ).toHaveBeenCalledWith(
      expect.anything(),
      "study_index",
      expect.objectContaining({
        offset: "1000",
        limit: "1000",
      }),
      true
    );
  });

  it("returns 404 for invalid notes page numbers", async () => {
    for (const page of [
      "0",
      "-1",
      "1.5",
      "abc",
      "10001",
    ]) {
      const response = await notesSitemap(
        context(
          `/notes-sitemap.xml?page=${page}`
        )
      );

      expect(response.status).toBe(404);
    }
  });

  it("returns 404 for nonexistent notes pages", async () => {
    const response = await notesSitemap(
      context("/notes-sitemap.xml?page=2")
    );

    expect(response.status).toBe(404);
  });

  it("returns 404 when notes indexing is disabled", async () => {
    notesEnabled = false;

    const response = await notesSitemap(
      context("/notes-sitemap.xml")
    );

    expect(response.status).toBe(404);
  });

  it("includes valid lastmod timestamps", async () => {
    const response = await notesSitemap(
      context("/notes-sitemap.xml")
    );

    const document = parseXml(
      await response.text()
    );

    expect(
      document.getElementsByTagName(
        "lastmod"
      )[0]?.textContent
    ).toBe(PAST);
  });

  it("rejects external note URLs", async () => {
    notes[0].path =
      "https://external.example/test/";

    const response = await notesSitemap(
      context("/notes-sitemap.xml")
    );

    expect(response.status).toBe(503);
  });

  it("supports HEAD for notes sitemap requests", async () => {
    const response = await notesSitemap(
      context("/notes-sitemap.xml", "HEAD")
    );

    expect(response.status).toBe(200);

    expect(await response.text()).toBe("");

    expect(
      response.headers.get("Cache-Control")
    ).toBe("no-store");
  });

  it("returns 503 for notes database failures", async () => {
    mocks.studyRead.mockRejectedValue(
      new Error("Notes database unavailable")
    );

    const response = await notesSitemap(
      context("/notes-sitemap.xml")
    );

    expect(response.status).toBe(503);

    expect(
      response.headers.get("Retry-After")
    ).toBe("60");
  });
});