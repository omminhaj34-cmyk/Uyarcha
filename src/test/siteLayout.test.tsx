import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Layout from "@/components/Layout";
import NotFound from "@/pages/NotFound";
import {
  DEFAULT_SITE_TAGLINE,
  FOOTER_QUICK_LINKS,
  MAIN_NAV_ITEMS,
} from "@/lib/siteConfig";
import { renderSsrFooter, renderSsrHeader, wrapSsrPage } from "../../functions/_shared/siteLayout";

const mocks = vi.hoisted(() => ({
  getPublishedPosts: vi.fn().mockResolvedValue([
    {
      id: "post-1",
      slug: "typescript-patterns",
      title: "TypeScript Architecture Patterns",
      content: "<p>Architecture</p>",
      excerpt: "Practical patterns for scalable TypeScript codebases.",
      category: "Engineering",
      image: null,
      author: "Uyarcha Team",
      status: "published",
      deleted: false,
      featured: true,
      views: 10,
      tags: ["TypeScript"],
      publish_date: "2026-12-10T00:00:00Z",
      created_at: "2026-12-10T00:00:00Z",
    },
  ]),
}));

vi.mock("@/queries/posts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/queries/posts")>();
  return {
    ...actual,
    getPublishedPosts: mocks.getPublishedPosts,
  };
});

describe("Shared navigation, layout, footer, and 404 page", () => {
  it("defines the exact nav order, Certificates label, and trailing-slash URLs", () => {
    expect(MAIN_NAV_ITEMS.map((item) => item.label)).toEqual([
      "Home",
      "Blog",
      "Jobs",
      "Notes",
      "Certificates",
      "About",
      "Contact",
      "Privacy Policy",
    ]);

    for (const item of [...MAIN_NAV_ITEMS, ...FOOTER_QUICK_LINKS]) {
      expect(item.to.endsWith("/")).toBe(true);
    }

    const footerLabels = FOOTER_QUICK_LINKS.map((item) => item.label);
    expect(footerLabels).toContain("Editorial Policy");
    expect(footerLabels).toContain("Terms and Conditions");
    expect(footerLabels).toContain("Disclaimer");
    expect(footerLabels).toContain("Career Resources");
  });

  it("renders skip link, main-content landmark, shared nav, and siteConfig tagline in Layout", () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={["/"]}>
          <Layout>
            <div>Body content</div>
          </Layout>
        </MemoryRouter>
      </HelmetProvider>,
    );

    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(skip).toHaveAttribute("href", "#main-content");
    expect(document.getElementById("main-content")?.tagName).toBe("MAIN");
    expect(screen.getAllByRole("link", { name: "Certificates" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Technology, AI and Software Engineering/)).toBeInTheDocument();
    expect(DEFAULT_SITE_TAGLINE).toContain("Technology, AI and Software Engineering");
  });

  it("uses Layout, noindex, Home/Blog/Jobs links, and latest articles on NotFound", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/missing-page/"]}>
            <NotFound />
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Browse Blog" })).toHaveAttribute("href", "/blog/");
    expect(screen.getByRole("link", { name: "Explore Jobs" })).toHaveAttribute("href", "/jobs/");

    await waitFor(() => {
      expect(screen.getByText("TypeScript Architecture Patterns")).toBeInTheDocument();
      const robots = document.head.querySelector('meta[name="robots"]');
      expect(robots?.getAttribute("content")).toContain("noindex");
    });
  });

  it("renders matching shared header, footer, and main landmark in SSR siteLayout", () => {
    const headerHtml = renderSsrHeader("/blog/");
    const footerHtml = renderSsrFooter();
    const wrapped = wrapSsrPage("/notes/", "<h1>Notes</h1>");

    for (const item of MAIN_NAV_ITEMS) {
      expect(headerHtml).toContain(`href="${item.to}"`);
      expect(headerHtml).toContain(`>${item.label}<`);
    }
    expect(headerHtml).not.toContain(">Certificate<");
    expect(footerHtml).toContain(DEFAULT_SITE_TAGLINE);
    expect(footerHtml).toContain('href="/editorial-policy/"');
    expect(footerHtml).toContain('href="/terms/"');
    expect(footerHtml).toContain('href="/disclaimer/"');
    expect(footerHtml).toContain('href="/career-resources/"');
    expect(wrapped).toContain('href="#main-content"');
    expect(wrapped).toContain('<main id="main-content"');
  });
});
