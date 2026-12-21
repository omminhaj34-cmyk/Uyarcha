import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Seo from "@/components/Seo";
import AuthorPage from "@/pages/AuthorPage";
import { DEFAULT_ARTICLE_AUTHOR } from "@/lib/siteConfig";
import type { Article } from "@/types/post";
import { renderArticle } from "../../functions/_shared/articleRenderer";
import { publicAuthorPage } from "../../functions/_shared/authorPage";
import type { PagesContext } from "../../functions/_shared/pages";

const authorMocks = vi.hoisted(() => ({
  getAuthorById: vi.fn(),
  getAuthorBySlug: vi.fn(),
  getPostsByAuthorSlug: vi.fn(),
}));

vi.mock("@/queries/authors", () => ({
  getAuthorById: authorMocks.getAuthorById,
  getAuthorBySlug: authorMocks.getAuthorBySlug,
  getPostsByAuthorSlug: authorMocks.getPostsByAuthorSlug,
}));

const sampleArticle: Article = {
  id: "post-1",
  slug: "modern-react-seo",
  title: "Modern React SEO",
  content: "<p>Structured metadata for React web applications.</p>",
  excerpt: "Learn structured metadata.",
  category: "Engineering",
  image: "https://example.com/seo.webp",
  author: "Minhaj",
  status: "published",
  deleted: false,
  featured: false,
  views: 25,
  tags: ["SEO"],
  publish_date: "2026-12-01T10:00:00Z",
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-18T12:00:00Z",
};

function pagesContext(path: string, envOverrides: Record<string, unknown> = {}): PagesContext {
  return {
    request: new Request(`https://uyarcha.tech${path}`),
    env: {
      VITE_SUPABASE_URL: "https://db.example.test",
      VITE_SUPABASE_ANON_KEY: "sb_publishable_fixture",
      ASSETS: {
        fetch: async () =>
          new Response(
            '<head><title>Uyarcha</title></head><body><div id="root"></div></body>',
            { status: 200 },
          ),
      },
      ...envOverrides,
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SEO JSON-LD, dateModified, and author pages", () => {
  it("emits BlogPosting dateModified, author URL, and BreadcrumbList on inner pages via Seo", async () => {
    render(
      <HelmetProvider>
        <Seo
          title="Modern React SEO | Uyarcha"
          description="Learn structured metadata."
          path="/article/modern-react-seo/"
          article={{
            headline: "Modern React SEO",
            publishedAt: "2026-12-01T10:00:00Z",
            modifiedAt: "2026-12-18T12:00:00Z",
            author: "Minhaj",
            language: "en",
          }}
        />
      </HelmetProvider>,
    );

    await waitFor(() => {
      const scripts = Array.from(
        document.head.querySelectorAll('script[type="application/ld+json"]'),
      ).map((node) => JSON.parse(node.textContent || "{}"));

      const blogPosting = scripts.find((s) => s["@type"] === "BlogPosting");
      const breadcrumbs = scripts.find((s) => s["@type"] === "BreadcrumbList");

      expect(blogPosting).toMatchObject({
        "@type": "BlogPosting",
        datePublished: "2026-12-01T10:00:00Z",
        dateModified: "2026-12-18T12:00:00Z",
        author: {
          "@type": "Person",
          name: "Minhaj",
          url: "https://uyarcha.tech/author/minhaj/",
        },
      });
      expect(breadcrumbs?.itemListElement).toHaveLength(3);
      expect(breadcrumbs?.itemListElement[1]).toMatchObject({
        name: "Blog",
        item: "https://uyarcha.tech/blog/",
      });
    });
  });

  it("renders SSR article HTML with dateModified, BreadcrumbList, author link, and bio box", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ ads_enabled: false }]))));

    const response = await renderArticle(pagesContext("/article/modern-react-seo/"), sampleArticle);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('"dateModified":"2026-12-18T12:00:00.000Z"');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).toContain('href="/author/minhaj/"');
    expect(html).toContain("About the author");
  });

  it("renders AuthorPage profile and articles, and handles missing authors with noindex", async () => {
    authorMocks.getAuthorBySlug.mockResolvedValueOnce({
      slug: "minhaj",
      name: "Minhaj",
      role: "Software Engineer",
      bio: "Building Uyarcha web platforms.",
    });
    authorMocks.getPostsByAuthorSlug.mockResolvedValueOnce([sampleArticle]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { unmount } = render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/author/minhaj/"]}>
            <Routes>
              <Route path="/author/:slug" element={<AuthorPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Minhaj" })).toBeVisible();
      expect(screen.getByText("Modern React SEO")).toBeVisible();
    });
    unmount();

    authorMocks.getAuthorBySlug.mockResolvedValueOnce(null);
    authorMocks.getPostsByAuthorSlug.mockResolvedValueOnce([]);

    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/author/unknown-person/"]}>
            <Routes>
              <Route path="/author/:slug" element={<AuthorPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Author not found" })).toBeVisible();
      expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toContain("noindex");
    });
  });

  it("returns 301 trailing-slash redirect and 404/noindex from SSR publicAuthorPage", async () => {
    const redirect = await publicAuthorPage(pagesContext("/author/uyarcha-team"));
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get("Location")).toBe("/author/uyarcha-team/");

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([]))));
    const missing = await publicAuthorPage(pagesContext("/author/does-not-exist/"));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(DEFAULT_ARTICLE_AUTHOR).toBe("Uyarcha Team");
  });

  it("demotes body <h1> headings to <h2> in SSR article rendering so only the page title is <h1>", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ ads_enabled: false }]))));

    const response = await renderArticle(pagesContext("/article/modern-react-seo/"), {
      ...sampleArticle,
      content: "<h1>Duplicate body heading</h1><p>Detailed content.</p>",
    });
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain("<h2>Duplicate body heading</h2>");
  });

  it("uses linked authors table profile over legacy text, formats dates in Asia/Kolkata, and renders Updated date in SSR", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ ads_enabled: false }]))));

    const response = await renderArticle(pagesContext("/article/modern-react-seo/"), {
      ...sampleArticle,
      author: "Uyarcha Editorial",
      publish_date: "2026-12-01T20:00:00Z", // 2026-12-02 01:30 IST
      updated_at: "2026-12-18T12:00:00Z",   // 2026-12-18 17:30 IST
      author_id: "author-uuid-1",
      author_profile: {
        id: "author-uuid-1",
        slug: "uyarcha-team",
        name: "Uyarcha Team",
        role: "Editorial & Engineering Team",
        bio: "Author profile bio from DB.",
      },
    });
    const html = await response.text();

    expect(html).toContain('href="/author/uyarcha-team/"');
    expect(html).toContain("Author profile bio from DB.");
    expect(html).toContain('"name":"Uyarcha Team"');
    expect(html).toContain('"url":"https://uyarcha.tech/author/uyarcha-team/"');
    expect(html.split('id="article-page-data"')[0]).not.toContain("Uyarcha Editorial");
    expect(html).toContain("December 2, 2026");
    expect(html).toContain("Updated December 18, 2026");
  });
});
