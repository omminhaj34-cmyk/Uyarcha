// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import { notesPage } from "../../functions/_shared/notesPage";
import { combinedSitemap } from "../../functions/_shared/studySitemap";
import { onRequest as adminPage } from "../../functions/admin/[[path]]";
import type { PagesContext } from "../../functions/_shared/pages";
import { detectMediaType } from "../../supabase/functions/_shared/mediaValidation";
import { normalizeDriveLink } from "@/lib/driveLink";
import { defaultStudySettings, parseStudyPath, readStudyBrowse, studyPath } from "@/lib/study";

const published = {
  id: "test-note", slug: "published-note", title: "Graph theory & <sets>", description: "Mathematics revision", content: '<p>Graph theory</p><img src=x onerror="unsafe()">',
  category_name: "Module Notes", subject_id: "test-subject", subject_code: "MAT101", subject_name: "Mathematics", subject_slug: "mathematics",
  university_slug: "ktu", university_name: "KTU", scheme_slug: "2024", scheme_name: "2024", course_slug: "btech", course_name: "B.Tech",
  branch_slug: "cse", branch_name: "CSE", semester_number: 1, module_number: 1, author: "Test author",
  external_url: "https://drive.google.com/file/d/Graph_Fixture/view?resourcekey=0-Fixture",
  category_kind: "notes", allow_index: true,
  published_at: "2026-12-12T00:00:00Z", updated_at: "2026-12-12T00:00:00Z",
};

const unclassified = {
  ...published, id: "unclassified-note", slug: "unclassified-note", title: "Independent revision guide",
  content: "<p>Review manifolds</p><script>untrusted()</script>", tags: ["revision"],
  category_name: null, category_kind: null, subject_id: null, subject_code: null, subject_name: null, subject_slug: null,
  university_slug: null, university_name: null, scheme_slug: null, scheme_name: null, course_slug: null, course_name: null,
  branch_slug: null, branch_name: null, semester_number: null, module_number: null, author: null,
  external_url: "https://drive.google.com/drive/folders/IndependentFixture",
};

function context(path: string): PagesContext {
  return {
    request: new Request(`https://uyarcha.tech${path}`),
    env: {
      VITE_SUPABASE_URL: "https://test-backend.example",
      VITE_SUPABASE_ANON_KEY: "public-test-key",
      ASSETS: { fetch: async (input) => {
        const url = new URL(String(input), "https://uyarcha.tech");
        if (url.pathname === "/sitemap.xml") {
          return new Response('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://uyarcha.tech/</loc></url></urlset>');
        }
        return new Response('<!doctype html><html><head><title>Uyarcha</title></head><body><div id="root"></div></body></html>');
      } },
    },
  };
}

function stubSupabase() {
  const fetcher = vi.fn(async (input: URL) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/site_settings")) return Response.json([defaultStudySettings]);
    if (url.pathname.endsWith("/public_notes") && url.searchParams.get("slug") === "eq.published-note") return Response.json([published]);
    if (url.pathname.endsWith("/public_notes") && url.searchParams.get("slug") === "eq.unclassified-note") return Response.json([unclassified]);
    if (url.pathname.endsWith("/public_notes")) return Response.json([]);
    if (url.pathname.endsWith("/study_resource_page")) return Response.json(url.searchParams.get("p_kind") ? [published] : [published, unclassified]);
    if (url.pathname.endsWith("/study_options")) return Response.json([]);
    if (url.pathname.endsWith("/study_index")) return Response.json([published, unclassified].map((note) => ({
      path: `/notes/resource/${note.slug}/`, updated_at: note.updated_at,
    })), {
      headers: { "Content-Range": "0-1/2" },
    });
    throw new Error(`Unexpected test URL ${url.pathname}`);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

describe("Study routes and links", () => {
  it("round-trips the requested KTU route and supports an explicit course", () => {
    const filters = { university: "ktu", scheme: "2024", course: "btech", branch: "cse", semester: "1", subject: "mathematics" };
    expect(studyPath(filters)).toBe("/notes/ktu/2024/cse/s1/mathematics/");
    expect(parseStudyPath(studyPath(filters))).toEqual(filters);
    const other = { ...filters, course: "mtech" };
    expect(studyPath(other)).toBe("/notes/ktu/2024/course/mtech/cse/s1/mathematics/");
    expect(parseStudyPath(studyPath(other))).toEqual(other);
    expect(parseStudyPath("/notes/ktu/2024/cse/s0/")).toBeNull();
    expect(parseStudyPath("/notes/resource/published-note/")).toBeNull();
    expect(readStudyBrowse(filters, new URLSearchParams("search=%20MATH%20%20theory%20&kind=textbooks&module=3")))
      .toEqual({ filters, search: "MATH theory", kind: "textbooks", module: 3 });
    expect(studyPath(filters, "", "textbooks", 3)).toBe("/notes/ktu/2024/cse/s1/mathematics/?kind=textbooks&module=3");
  });

  it("validates managed image signatures and rejects PDF uploads", () => {
    expect(detectMediaType(new TextEncoder().encode("%PDF-1.7\n"))).toBeNull();
    expect(detectMediaType(new TextEncoder().encode("<html>.pdf</html>"))).toBeNull();
    expect(detectMediaType(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10))?.mime).toBe("image/png");
  });

  it("normalizes Drive share links and keeps only the resource key", () => {
    expect(normalizeDriveLink(" https://DRIVE.GOOGLE.COM/open?id=Graph_Fixture&usp=sharing&resourcekey=0-Fixture ")).toBe(published.external_url);
    expect(normalizeDriveLink("https://drive.google.com/uc?export=download&id=Graph_Fixture")).toBe("https://drive.google.com/file/d/Graph_Fixture/view");
    expect(normalizeDriveLink("https://drive.google.com/drive/u/1/folders/Books_fixture")).toBe("https://drive.google.com/drive/folders/Books_fixture");
    expect(normalizeDriveLink("https://docs.google.com/document/d/Graph_Fixture/edit?usp=sharing")).toBe("https://docs.google.com/document/d/Graph_Fixture/view");
    for (const url of ["http://drive.google.com/file/d/File/view", "https://drive.google.com.evil.test/file/d/File/view",
      "https://drive.google.com@evil.test/file/d/File/view", "https://drive.google.com/file/d/../view",
      "https://drive.google.com/redirect?next=https://evil.test", "https://drive.google.com\\evil.test/file/d/File/view", "javascript:alert(1)"]) {
      expect(normalizeDriveLink(url)).toBeNull();
    }
  });
});

describe("Cloudflare Pages routes", () => {
  it("serves crawler-visible content and safe metadata for a published note", async () => {
    stubSupabase();
    const response = await notesPage(context("/notes/resource/published-note/"));
    expect(response.status).toBe(200);
    const body = await response.text();
    const dom = new JSDOM(body);
    const { document } = dom.window;
    expect(document.querySelector("h1")?.textContent).toBe(published.title);
    expect(document.querySelector("article img")).toBeNull();
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://uyarcha.tech/notes/resource/published-note/");
    expect([...document.querySelectorAll('script[type="application/ld+json"]')].map((node) => JSON.parse(node.textContent)["@type"]))
      .toEqual(["LearningResource", "BreadcrumbList"]);
    const link = [...document.querySelectorAll("a")].find((anchor) => anchor.textContent === "Open Resource");
    expect(link?.getAttribute("href")).toBe(published.external_url);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(document.querySelector('a[href$="/download/"]')).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    dom.window.close();
  });

  it("renders an unclassified note in All Notes and serves its detail and folder link", async () => {
    const backend = stubSupabase();
    const catalog = await notesPage(context("/notes/"));
    expect(await catalog.text()).toContain('<a href="/notes/resource/unclassified-note/">Independent revision guide</a>');
    const response = await notesPage(context("/notes/resource/unclassified-note/"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-robots-tag")).toBeNull();
    const dom = new JSDOM(await response.text());
    const { document } = dom.window;
    expect(document.title).toBe(unclassified.title);
    expect(document.querySelector("article")?.textContent).toContain("Review manifolds");
    expect(document.querySelector("article")?.textContent).not.toMatch(/null|undefined|untrusted\(\)| · /);
    expect(document.querySelector('a[href="https://drive.google.com/drive/folders/IndependentFixture"]')?.getAttribute("target")).toBe("_blank");
    const structured = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
    expect(structured).not.toHaveProperty("about");
    expect(structured).not.toHaveProperty("learningResourceType");
    expect(backend.mock.calls.map(([url]) => url).some((url) => url.searchParams.has("subject_id"))).toBe(false);
    dom.window.close();
  });

  it("retires PDF, download, and thumbnail endpoints without a storage request", async () => {
    const backend = stubSupabase();
    expect((await notesPage(context("/notes/resource/published-note/pdf/"))).status).toBe(404);
    expect((await notesPage(context("/notes/resource/published-note/download/"))).status).toBe(404);
    expect((await notesPage(context("/notes/resource/published-note/thumbnail/"))).status).toBe(404);
    expect(backend).not.toHaveBeenCalled();
    const missing = await notesPage(context("/notes/resource/draft-note/"));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("renders the first resource page with server-side filters and noindex on search URLs", async () => {
    const backend = stubSupabase();
    const response = await notesPage(context("/notes/?search=Graph+theory&kind=notes&module=1"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(await response.text()).toContain("Open Resource");
    const call = backend.mock.calls.map(([url]) => url).find((url) => url.pathname.endsWith("/study_resource_page"));
    expect(call?.searchParams.get("p_query")).toBe("Graph theory");
    expect(call?.searchParams.get("p_kind")).toBe("notes");
    expect(call?.searchParams.get("p_module")).toBe("1");
    expect(call?.searchParams.get("p_limit")).toBe("12");
  });

  it("merges eligible Notes URLs into the existing sitemap and marks deep CMS URLs noindex", async () => {
    stubSupabase();
    const sitemap = await combinedSitemap(context("/sitemap.xml"));
    const xml = await sitemap.text();
    expect(xml).toContain("<loc>https://uyarcha.tech/</loc>");
    expect(xml).toContain("<loc>https://uyarcha.tech/notes/</loc>");
    expect(xml).toContain("<loc>https://uyarcha.tech/notes/resource/published-note/</loc>");
    expect(xml).toContain("<loc>https://uyarcha.tech/notes/resource/unclassified-note/</loc>");
    expect(xml).not.toContain("/admin");
    const shell = await adminPage(context("/admin/notes/new"));
    expect(shell.status).toBe(200);
    expect(shell.headers.get("x-robots-tag")).toBe("noindex");
    expect(shell.headers.get("cache-control")).toBe("no-store");
    expect(shell.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect((await adminPage(context("/admin/unrecognized"))).status).toBe(404);
  });
});
