// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";

import { notesPage } from "../../functions/_shared/notesPage";
import { combinedSitemap } from "../../functions/_shared/studySitemap";
import { onRequest as adminPage } from "../../functions/admin/[[path]]";
import type { PagesContext } from "../../functions/_shared/pages";

import { detectMediaType } from "../../supabase/functions/_shared/mediaValidation";
import { normalizeDriveLink } from "@/lib/driveLink";

import {
  defaultStudySettings,
  parseStudyPath,
  readStudyBrowse,
  studyPath,
} from "@/lib/study";

// ============================================================
// TEST FIXTURES
// ============================================================

const published = {
  id: "test-note",
  slug: "published-note",
  title: "Graph theory & <sets>",
  description: "Mathematics revision",
  content: '<p>Graph theory</p><img src=x onerror="unsafe()">',

  category_name: "Module Notes",
  subject_id: "test-subject",
  subject_code: "MAT101",
  subject_name: "Mathematics",
  subject_slug: "mathematics",

  university_slug: "ktu",
  university_name: "KTU",

  scheme_slug: "2024",
  scheme_name: "2024",

  course_slug: "btech",
  course_name: "B.Tech",

  branch_slug: "cse",
  branch_name: "CSE",

  semester_number: 1,
  module_number: 1,

  author: "Test author",

  external_url:
    "https://drive.google.com/file/d/Graph_Fixture/view?resourcekey=0-Fixture",

  category_kind: "notes",
  allow_index: true,

  published_at: "2026-12-12T00:00:00Z",
  updated_at: "2026-12-12T00:00:00Z",
};

const unclassified = {
  ...published,

  id: "unclassified-note",
  slug: "unclassified-note",
  title: "Independent revision guide",

  content:
    "<p>Review manifolds</p><script>untrusted()</script>",

  tags: ["revision"],

  category_name: null,
  category_kind: null,

  subject_id: null,
  subject_code: null,
  subject_name: null,
  subject_slug: null,

  university_slug: null,
  university_name: null,

  scheme_slug: null,
  scheme_name: null,

  course_slug: null,
  course_name: null,

  branch_slug: null,
  branch_name: null,

  semester_number: null,
  module_number: null,

  author: null,

  external_url:
    "https://drive.google.com/drive/folders/IndependentFixture",
};

const publishedArticle = {
  id: "test-article-1",
  slug: "test-published-article",
  title: "Test Published Article",
};

// ============================================================
// CLOUDFLARE PAGES TEST CONTEXT
// ============================================================

function context(path: string): PagesContext {
  return {
    request: new Request(`https://uyarcha.tech${path}`),

    env: {
      VITE_SUPABASE_URL: "https://test-backend.example",
      VITE_SUPABASE_ANON_KEY: "public-test-key",

      ASSETS: {
        fetch: async (input) => {
          const url = new URL(
            String(input),
            "https://uyarcha.tech",
          );

          if (url.pathname === "/sitemap.xml") {
            return new Response(
              '<?xml version="1.0"?>' +
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
                "<url><loc>https://uyarcha.tech/</loc></url>" +
                "</urlset>",
            );
          }

          return new Response(
            "<!doctype html>" +
              "<html>" +
              "<head><title>Uyarcha</title></head>" +
              '<body><div id="root"></div></body>' +
              "</html>",
          );
        },
      },
    },
  };
}

// ============================================================
// MOCK SUPABASE BACKEND
// ============================================================

function stubSupabase() {
  const fetcher = vi.fn(async (input: URL) => {
    const url = new URL(input);

    // Dynamic article sitemap
    if (url.pathname.endsWith("/posts")) {
      return Response.json([publishedArticle]);
    }

    // Site settings
    if (url.pathname.endsWith("/site_settings")) {
      return Response.json([defaultStudySettings]);
    }

    // Published note
    if (
      url.pathname.endsWith("/public_notes") &&
      url.searchParams.get("slug") === "eq.published-note"
    ) {
      return Response.json([published]);
    }

    // Unclassified note
    if (
      url.pathname.endsWith("/public_notes") &&
      url.searchParams.get("slug") === "eq.unclassified-note"
    ) {
      return Response.json([unclassified]);
    }

    // Missing or unavailable note
    if (url.pathname.endsWith("/public_notes")) {
      return Response.json([]);
    }

    // Notes resource listing
    if (url.pathname.endsWith("/study_resource_page")) {
      return Response.json(
        url.searchParams.get("p_kind")
          ? [published]
          : [published, unclassified],
      );
    }

    // Curriculum options
    if (url.pathname.endsWith("/study_options")) {
      return Response.json([]);
    }

    // Dynamic notes sitemap
    if (url.pathname.endsWith("/study_index")) {
      return Response.json(
        [published, unclassified].map((note) => ({
          path: `/notes/resource/${note.slug}/`,
          updated_at: note.updated_at,
        })),
        {
          headers: {
            "Content-Range": "0-1/2",
          },
        },
      );
    }

    throw new Error(
      `Unexpected test URL ${url.pathname}`,
    );
  });

  vi.stubGlobal("fetch", fetcher);

  return fetcher;
}

// Restore global mocks after every test
afterEach(() => {
  vi.unstubAllGlobals();
});

// ============================================================
// STUDY ROUTES AND LINKS
// ============================================================

describe("Study routes and links", () => {
  // TEST 1
  it("round-trips the requested KTU route and supports an explicit course", () => {
    const filters = {
      university: "ktu",
      scheme: "2024",
      course: "btech",
      branch: "cse",
      semester: "1",
      subject: "mathematics",
    };

    expect(studyPath(filters)).toBe(
      "/notes/ktu/2024/cse/s1/mathematics/",
    );

    expect(
      parseStudyPath(studyPath(filters)),
    ).toEqual(filters);

    const other = {
      ...filters,
      course: "mtech",
    };

    expect(studyPath(other)).toBe(
      "/notes/ktu/2024/course/mtech/cse/s1/mathematics/",
    );

    expect(
      parseStudyPath(studyPath(other)),
    ).toEqual(other);

    expect(
      parseStudyPath("/notes/ktu/2024/cse/s0/"),
    ).toBeNull();

    expect(
      parseStudyPath("/notes/resource/published-note/"),
    ).toBeNull();

    expect(
      readStudyBrowse(
        filters,
        new URLSearchParams(
          "search=%20MATH%20%20theory%20&kind=textbooks&module=3",
        ),
      ),
    ).toEqual({
      filters,
      search: "MATH theory",
      kind: "textbooks",
      module: 3,
    });

    expect(
      studyPath(filters, "", "textbooks", 3),
    ).toBe(
      "/notes/ktu/2024/cse/s1/mathematics/?kind=textbooks&module=3",
    );
  });

  // TEST 2
  it("validates managed image signatures and rejects PDF uploads", () => {
    expect(
      detectMediaType(
        new TextEncoder().encode("%PDF-1.7\n"),
      ),
    ).toBeNull();

    expect(
      detectMediaType(
        new TextEncoder().encode("<html>.pdf</html>"),
      ),
    ).toBeNull();

    expect(
      detectMediaType(
        Uint8Array.of(
          137,
          80,
          78,
          71,
          13,
          10,
          26,
          10,
        ),
      )?.mime,
    ).toBe("image/png");
  });

  // TEST 3
  it("normalizes Drive share links and keeps only the resource key", () => {
    expect(
      normalizeDriveLink(
        " https://DRIVE.GOOGLE.COM/open?id=Graph_Fixture&usp=sharing&resourcekey=0-Fixture ",
      ),
    ).toBe(published.external_url);

    expect(
      normalizeDriveLink(
        "https://drive.google.com/uc?export=download&id=Graph_Fixture",
      ),
    ).toBe(
      "https://drive.google.com/file/d/Graph_Fixture/view",
    );

    expect(
      normalizeDriveLink(
        "https://drive.google.com/drive/u/1/folders/Books_fixture",
      ),
    ).toBe(
      "https://drive.google.com/drive/folders/Books_fixture",
    );

    expect(
      normalizeDriveLink(
        "https://docs.google.com/document/d/Graph_Fixture/edit?usp=sharing",
      ),
    ).toBe(
      "https://docs.google.com/document/d/Graph_Fixture/view",
    );

    const invalidUrls = [
      "http://drive.google.com/file/d/File/view",
      "https://drive.google.com.evil.test/file/d/File/view",
      "https://drive.google.com@evil.test/file/d/File/view",
      "https://drive.google.com/file/d/../view",
      "https://drive.google.com/redirect?next=https://evil.test",
      "https://drive.google.com\\evil.test/file/d/File/view",
      "javascript:alert(1)",
    ];

    for (const url of invalidUrls) {
      expect(normalizeDriveLink(url)).toBeNull();
    }
  });
});

// ============================================================
// CLOUDFLARE PAGES ROUTES
// ============================================================

describe("Cloudflare Pages routes", () => {
  // TEST 4
  it("serves crawler-visible content and safe metadata for a published note", async () => {
    stubSupabase();

    const response = await notesPage(
      context("/notes/resource/published-note/"),
    );

    expect(response.status).toBe(200);

    const body = await response.text();

    const dom = new JSDOM(body);
    const { document } = dom.window;

    expect(
      document.querySelector("h1")?.textContent,
    ).toBe(published.title);

    expect(
      document.querySelector("article img"),
    ).toBeNull();

    expect(
      document
        .querySelector('link[rel="canonical"]')
        ?.getAttribute("href"),
    ).toBe(
      "https://uyarcha.tech/notes/resource/published-note/",
    );

    const structuredData = [
      ...document.querySelectorAll(
        'script[type="application/ld+json"]',
      ),
    ].map(
      (node) =>
        JSON.parse(node.textContent)["@type"],
    );

    expect(structuredData).toEqual([
      "LearningResource",
      "BreadcrumbList",
    ]);

    const link = [
      ...document.querySelectorAll("a"),
    ].find(
      (anchor) =>
        anchor.textContent === "External download",
    );

    expect(
      link?.getAttribute("href"),
    ).toBe(published.external_url);

    expect(
      link?.getAttribute("target"),
    ).toBe("_blank");

    expect(
      link?.getAttribute("rel"),
    ).toBe("nofollow noopener noreferrer");

    expect(
      document.querySelector('a[href$="/download/"]'),
    ).toBeNull();

    expect(
      document.querySelector("iframe"),
    ).toBeNull();

    dom.window.close();
  });

  // TEST 5
  it("renders an unclassified note in All Notes and serves its detail and folder link", async () => {
    const backend = stubSupabase();

    const catalog = await notesPage(
      context("/notes/"),
    );

    expect(
      await catalog.text(),
    ).toContain(
      '<a href="/notes/resource/unclassified-note/">Independent revision guide</a>',
    );

    const response = await notesPage(
      context("/notes/resource/unclassified-note/"),
    );

    expect(response.status).toBe(200);

    expect(
      response.headers.get("x-robots-tag"),
    ).toBeNull();

    const dom = new JSDOM(
      await response.text(),
    );

    const { document } = dom.window;

    expect(document.title).toBe(
      unclassified.title,
    );

    expect(
      document.querySelector("article")?.textContent,
    ).toContain("Review manifolds");

    expect(
      document.querySelector("article")?.textContent,
    ).not.toMatch(
      /null|undefined|untrusted\(\)| · /,
    );

    expect(
      document
        .querySelector(
          'a[href="https://drive.google.com/drive/folders/IndependentFixture"]',
        )
        ?.getAttribute("target"),
    ).toBe("_blank");

    const structured = JSON.parse(
      document.querySelector(
        'script[type="application/ld+json"]',
      ).textContent,
    );

    expect(structured).not.toHaveProperty("about");

    expect(structured).not.toHaveProperty(
      "learningResourceType",
    );

    const subjectFilterUsed = backend.mock.calls
      .map(([url]) => url)
      .some(
        (url) =>
          url.searchParams.has("subject_id"),
      );

    expect(subjectFilterUsed).toBe(false);

    dom.window.close();
  });

  // TEST 6
  it("retires PDF, download, and thumbnail endpoints without a storage request", async () => {
    const backend = stubSupabase();

    expect(
      (
        await notesPage(
          context("/notes/resource/published-note/pdf/"),
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await notesPage(
          context("/notes/resource/published-note/download/"),
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await notesPage(
          context("/notes/resource/published-note/thumbnail/"),
        )
      ).status,
    ).toBe(404);

    expect(backend).not.toHaveBeenCalled();

    const missing = await notesPage(
      context("/notes/resource/draft-note/"),
    );

    expect(missing.status).toBe(404);

    expect(
      missing.headers.get("x-robots-tag"),
    ).toBe("noindex");
  });

  // TEST 7
  it("renders the first resource page with server-side filters and noindex on search URLs", async () => {
    const backend = stubSupabase();

    const response = await notesPage(
      context(
        "/notes/?search=Graph+theory&kind=notes&module=1",
      ),
    );

    expect(response.status).toBe(200);

    expect(
      response.headers.get("x-robots-tag"),
    ).toBe("noindex");

    expect(
      await response.text(),
    ).toContain("External download");

    const call = backend.mock.calls
      .map(([url]) => url)
      .find(
        (url) =>
          url.pathname.endsWith(
            "/study_resource_page",
          ),
      );

    expect(
      call?.searchParams.get("p_query"),
    ).toBe("Graph theory");

    expect(
      call?.searchParams.get("p_kind"),
    ).toBe("notes");

    expect(
      call?.searchParams.get("p_module"),
    ).toBe("1");

    expect(
      call?.searchParams.get("p_limit"),
    ).toBe("12");
  });

  // TEST 8
  it("merges live articles and eligible Notes URLs into the dynamic sitemap and marks deep CMS URLs noindex", async () => {
    const backend = stubSupabase();

    const sitemap = await combinedSitemap(
      context("/sitemap.xml"),
    );

    expect(sitemap.status).toBe(200);

    expect(
      sitemap.headers.get("cache-control"),
    ).toBe("no-store");

    const xml = await sitemap.text();

    // Homepage
    expect(xml).toContain(
      "<loc>https://uyarcha.tech/</loc>",
    );

    // Dynamic published article
    expect(xml).toContain(
      "<loc>https://uyarcha.tech/article/test-published-article/</loc>",
    );

    // Notes homepage
    expect(xml).toContain(
      "<loc>https://uyarcha.tech/notes/</loc>",
    );

    // Published note
    expect(xml).toContain(
      "<loc>https://uyarcha.tech/notes/resource/published-note/</loc>",
    );

    // Unclassified note
    expect(xml).toContain(
      "<loc>https://uyarcha.tech/notes/resource/unclassified-note/</loc>",
    );

    // Admin URLs must not be indexed
    expect(xml).not.toContain("/admin");

    // Verify dynamic article database request
    const postRequest = backend.mock.calls
      .map(([url]) => url)
      .find(
        (url) =>
          url.pathname.endsWith("/posts"),
      );

    expect(postRequest).toBeDefined();

    // Only eligible public statuses
    expect(
      postRequest?.searchParams.get("status"),
    ).toBe("in.(published,scheduled)");

    // Exclude deleted articles
    expect(
      postRequest?.searchParams.get("or"),
    ).toBe(
      "(deleted.is.null,deleted.is.false)",
    );

    // Exclude future publication dates
    expect(
      postRequest?.searchParams.get("publish_date"),
    ).toMatch(/^lte\./);

    // Verify admin route security
    const shell = await adminPage(
      context("/admin/notes/new"),
    );

    expect(shell.status).toBe(200);

    expect(
      shell.headers.get("x-robots-tag"),
    ).toBe("noindex");

    expect(
      shell.headers.get("cache-control"),
    ).toBe("no-store");

    expect(
      shell.headers.get("content-security-policy"),
    ).toContain("script-src 'self'");

    expect(
      (
        await adminPage(
          context("/admin/unrecognized"),
        )
      ).status,
    ).toBe(404);
  });
});

describe("Public Notes resource protection", () => {
  const route = "/notes/resource/published-note/";

  const oversized = "<p>" + "a".repeat(500001) + "</p>";

  const nested =
    "<div>".repeat(110) +
    "Nested study material" +
    "</div>".repeat(110);

  function mockContent(content: string) {
    const backend = stubSupabase();
    const original = backend.getMockImplementation()!;

    backend.mockImplementation(async (input: URL) => {
      const url = new URL(input);

      if (
        url.pathname.endsWith("/public_notes") &&
        url.searchParams.get("slug") === "eq.published-note"
      ) {
        return Response.json([
          { ...published, content },
        ]);
      }

      return original(input);
    });

    return backend;
  }

  function request(method = "GET"): PagesContext {
    const ctx = context(route);

    return {
      ...ctx,
      request: new Request(ctx.request.url, { method }),
    };
  }

  function expectUnavailable(response: Response) {
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(response.headers.get("Retry-After")).toBe("60");
  }

  it("rejects oversized Notes content", async () => {
    mockContent(oversized);

    expectUnavailable(await notesPage(request()));
  });

  it("rejects excessively nested Notes content", async () => {
    mockContent(nested);

    expectUnavailable(await notesPage(request()));
  });

  it("returns an empty HEAD response for oversized content", async () => {
    mockContent(oversized);

    const response = await notesPage(request("HEAD"));

    expectUnavailable(response);
    expect(await response.text()).toBe("");
  });

  it("returns an empty HEAD response for nested content", async () => {
    mockContent(nested);

    const response = await notesPage(request("HEAD"));

    expectUnavailable(response);
    expect(await response.text()).toBe("");
  });

  it("does not expose rejected Notes content", async () => {
    const marker = "PRIVATE_REJECTED_NOTE_MARKER";

    mockContent(oversized + marker);

    const response = await notesPage(request());

    expectUnavailable(response);
    expect(await response.text()).not.toContain(marker);
  });

  it("preserves valid Malayalam content", async () => {
    const text = "മലയാളം പഠന കുറിപ്പുകൾ";

    mockContent(`<p>${text}</p>`);

    const response = await notesPage(request());

    expect(response.status).toBe(200);
    expect(await response.text()).toContain(text);
  });

  it("preserves the Google Drive resource link", async () => {
    mockContent("<p>Valid study material</p>");

    const response = await notesPage(request());

    expect(response.status).toBe(200);

    const dom = new JSDOM(await response.text());

    const link = [...dom.window.document.querySelectorAll("a")]
      .find((anchor) => anchor.textContent === "External download");

    expect(link?.getAttribute("href")).toBe(published.external_url);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("nofollow noopener noreferrer");

    dom.window.close();
  });

  it("recovers after rejected Notes content", async () => {
    mockContent(oversized);

    expectUnavailable(await notesPage(request()));

    mockContent("<p>Recovered study material</p>");

    const response = await notesPage(request());

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Recovered study material");
  });

  it("returns 503 when the Notes database is unavailable", async () => {
    const backend = stubSupabase();

    backend.mockRejectedValue(new Error("Database unavailable"));

    expectUnavailable(await notesPage(request()));
  });

  it("returns 503 when the Notes homepage backend fails", async () => {
    const backend = stubSupabase();

    backend.mockRejectedValue(new Error("Database unavailable"));

    expectUnavailable(
      await notesPage(context("/notes/")),
    );
  });

  it("returns a controlled response when the HTML template is unavailable", async () => {
    mockContent("<p>Valid content</p>");

    const ctx = request();

    ctx.env.ASSETS.fetch = async () =>
      new Response("Missing template", { status: 404 });

    const response = await notesPage(ctx);

    expectUnavailable(response);

    expect(await response.text()).toBe(
      "Study resources temporarily unavailable",
    );
  });

  it("decodes HTML entities without double escaping", async () => {
    mockContent(
      "<p>Python &amp; Java &lt;example&gt; A&nbsp;B</p>",
    );

    const response = await notesPage(request());

    expect(response.status).toBe(200);

    const dom = new JSDOM(await response.text());

    const text = dom.window.document
      .querySelector("article")?.textContent;

    expect(text).toContain("Python & Java <example>");
    expect(text).toContain("A\u00a0B");
    expect(text).not.toContain("&amp;");
    expect(text).not.toContain("&lt;");

    dom.window.close();
  });

  it("prevents caching of rejected Notes responses", async () => {
    mockContent(oversized);

    const response = await notesPage(request());

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("prevents indexing of rejected Notes responses", async () => {
    mockContent(nested);

    const response = await notesPage(request());

    expect(response.status).toBe(503);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");

    const dom = new JSDOM(await response.text());

    expect(
      dom.window.document
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content"),
    ).toContain("noindex");

    dom.window.close();
  });

  it("provides retry instructions for temporary failures", async () => {
    mockContent(oversized);

    const response = await notesPage(request());

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("60");
  });
});
