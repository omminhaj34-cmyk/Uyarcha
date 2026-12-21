import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Sidebar from "@/components/Sidebar";
import ArticlePage from "@/pages/ArticlePage";
import { formatDisplayDate, SHOW_VIEW_COUNTS } from "@/lib/siteConfig";
import type { Article } from "@/types/post";

const mocks = vi.hoisted(() => ({
  getPostBySlug: vi.fn(),
  getPublishedPosts: vi.fn(),
  getTrendingPosts: vi.fn(),
  getRelatedPosts: vi.fn(),
  incrementViews: vi.fn(),
  getAuthorById: vi.fn(),
  getAuthorBySlug: vi.fn(),
}));

vi.mock("@/queries/posts", () => ({
  getPostBySlug: mocks.getPostBySlug,
  getPublishedPosts: mocks.getPublishedPosts,
  getTrendingPosts: mocks.getTrendingPosts,
  getRelatedPosts: mocks.getRelatedPosts,
  getNextPostCursor: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  categories: ["Engineering", "AI"],
  allTags: ["SEO"],
  calculateReadTime: () => "3 min read",
  incrementViews: mocks.incrementViews,
  getPublishedPosts: mocks.getPublishedPosts,
  getTrendingPosts: mocks.getTrendingPosts,
  getRelatedPosts: mocks.getRelatedPosts,
}));

vi.mock("@/queries/authors", () => ({
  getAuthorById: mocks.getAuthorById,
  getAuthorBySlug: mocks.getAuthorBySlug,
  getPostsByAuthorSlug: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/studyApi", () => ({
  useStudySettings: () => ({ data: undefined }),
  getStudySettings: vi.fn(),
  studySettingsKey: ["study-site-settings"],
}));

const baseArticle: Article = {
  id: "post-101",
  slug: "ist-dates-and-linked-author",
  title: "IST Dates and Linked Author",
  content: "<p>Detailed technical walkthrough.</p>",
  excerpt: "Walkthrough summary.",
  category: "Engineering",
  image: "",
  author: "Uyarcha Editorial",
  author_id: "author-1",
  author_profile: {
    id: "author-1",
    slug: "uyarcha-team",
    name: "Uyarcha Team",
    role: "Editorial & Engineering Team",
    bio: "Linked authors table biography.",
  },
  status: "published",
  deleted: false,
  featured: false,
  views: 420,
  tags: ["AI"],
  publish_date: "2026-12-01T20:00:00Z", // 2026-12-02 in Asia/Kolkata
  created_at: "2026-12-01T20:00:00Z",
  updated_at: "2026-12-18T12:00:00Z",
};

describe("CSR byline, IST dates, and view count visibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mocks.getPublishedPosts.mockResolvedValue([baseArticle]);
    mocks.getTrendingPosts.mockResolvedValue([baseArticle]);
    mocks.getRelatedPosts.mockResolvedValue([]);
    mocks.incrementViews.mockResolvedValue(undefined);
    mocks.getAuthorById.mockResolvedValue(null);
    mocks.getAuthorBySlug.mockResolvedValue(null);
  });

  it("formats dates in Asia/Kolkata regardless of UTC midnight rollover", () => {
    expect(formatDisplayDate("2026-12-01T20:00:00Z", "long")).toBe("December 2, 2026");
    expect(formatDisplayDate("2026-12-01T20:00:00Z", "month-day")).toBe("Dec 2");
  });

  it("renders linked author bio, JSON-LD author, IST dates + Updated date, and hides view counts while still tracking views", async () => {
    expect(SHOW_VIEW_COUNTS).toBe(false);
    mocks.getPostBySlug.mockResolvedValue(baseArticle);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/article/ist-dates-and-linked-author/"]}>
            <Routes>
              <Route path="/article/:slug" element={<ArticlePage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "IST Dates and Linked Author" })).toBeVisible();
    });

    const authorLinks = screen.getAllByRole("link", { name: "Uyarcha Team" });
    expect(authorLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of authorLinks) {
      expect(link).toHaveAttribute("href", "/author/uyarcha-team/");
    }
    expect(screen.queryByText("Uyarcha Editorial")).not.toBeInTheDocument();
    expect(screen.getByText("Linked authors table biography.")).toBeVisible();
    expect(screen.getByText("December 2, 2026")).toBeVisible();
    expect(screen.getByText(/Updated December 18, 2026/)).toBeVisible();
    expect(screen.queryByText(/420 views/)).not.toBeInTheDocument();
    expect(mocks.incrementViews).toHaveBeenCalledWith("post-101");

    await waitFor(() => {
      const scripts = Array.from(
        document.head.querySelectorAll('script[type="application/ld+json"]'),
      ).map((node) => JSON.parse(node.textContent || "{}"));
      const blogPosting = scripts.find((s) => s["@type"] === "BlogPosting");
      expect(blogPosting?.author).toMatchObject({
        "@type": "Person",
        name: "Uyarcha Team",
        url: "https://uyarcha.tech/author/uyarcha-team/",
      });
    });
  });

  it("hides view counts in Sidebar Trending Now while formatting Recent Posts dates in Asia/Kolkata", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Sidebar />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Trending Now")).toBeVisible();
      expect(screen.getByText("Recent Posts")).toBeVisible();
    });

    expect(screen.queryByText("420")).not.toBeInTheDocument();
    expect(screen.getByText("Dec 2")).toBeVisible();
  });
});
