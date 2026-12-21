import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dedupeHomeSections } from "@/lib/homeFeed";
import type { Article } from "@/types/post";

const mocks = vi.hoisted(() => ({
  getFeaturedPosts: vi.fn(),
  getTrendingPosts: vi.fn(),
  getPublishedPosts: vi.fn(),
}));

vi.mock("@/queries/posts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/queries/posts")>();
  return {
    ...actual,
    getFeaturedPosts: mocks.getFeaturedPosts,
    getTrendingPosts: mocks.getTrendingPosts,
    getPublishedPosts: mocks.getPublishedPosts,
  };
});

import Index from "@/pages/Index";

function makeArticle(id: string, overrides: Partial<Article> = {}): Article {
  return {
    id,
    slug: `article-${id}`,
    title: `Article Title ${id}`,
    content: "<p>Content</p>",
    excerpt: `Summary for ${id}`,
    category: "Technology",
    image: null,
    author: "Uyarcha Team",
    status: "published",
    deleted: false,
    featured: false,
    views: 100,
    tags: ["AI"],
    publish_date: "2026-12-10T00:00:00Z",
    created_at: "2026-12-10T00:00:00Z",
    ...overrides,
  };
}

describe("Home page deduplication and empty-section fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deduplicates Featured, Trending, and Latest by article ID and empties sparse sections", () => {
    const a1 = makeArticle("1", { featured: true });
    const a2 = makeArticle("2", { featured: true });
    const a3 = makeArticle("3");
    const a4 = makeArticle("4");
    const a5 = makeArticle("5");

    const full = dedupeHomeSections({
      featured: [a1, a2, a2],
      trending: [a1, a3, a2, a4],
      latest: [a4, a3, a5, a1],
    });

    expect(full.featured.map((p) => p.id)).toEqual(["1", "2"]);
    expect(full.trending.map((p) => p.id)).toEqual(["3", "4"]);
    expect(full.latest.map((p) => p.id)).toEqual(["5"]);

    const sparse = dedupeHomeSections({
      featured: [a1, a2],
      trending: [a1, a2],
      latest: [a2, a1],
    });

    expect(sparse.featured.map((p) => p.id)).toEqual(["1", "2"]);
    expect(sparse.trending).toEqual([]);
    expect(sparse.latest).toEqual([]);
  });

  it("renders unique articles from separate queries and hides empty Trending/Latest sections", async () => {
    const f1 = makeArticle("f1", { featured: true, title: "Featured Deep Dive" });
    const t1 = makeArticle("t1", { title: "Trending Guide" });
    const l1 = makeArticle("l1", { title: "Latest Engineering Post" });

    mocks.getFeaturedPosts.mockResolvedValue([f1]);
    mocks.getTrendingPosts.mockResolvedValue([f1, t1]);
    mocks.getPublishedPosts.mockResolvedValue([l1, t1, f1]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/"]}>
            <Index />
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Featured Deep Dive")).toHaveLength(1);
      expect(screen.getAllByText("Trending Guide")).toHaveLength(1);
      expect(screen.getAllByText("Latest Engineering Post")).toHaveLength(1);
    });

    expect(mocks.getFeaturedPosts).toHaveBeenCalled();
    expect(mocks.getTrendingPosts).toHaveBeenCalledWith(8);
    expect(mocks.getPublishedPosts).toHaveBeenCalled();
  });

  it("hides empty Trending and Latest sections when all available articles fit in Featured", async () => {
    const f1 = makeArticle("f1", { featured: true, title: "Only Featured Story" });
    mocks.getFeaturedPosts.mockResolvedValue([f1]);
    mocks.getTrendingPosts.mockResolvedValue([f1]);
    mocks.getPublishedPosts.mockResolvedValue([f1]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/"]}>
            <Index />
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Only Featured Story")).toHaveLength(1);
    });

    expect(screen.queryByRole("heading", { name: "Trending Now" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Latest Updates" })).not.toBeInTheDocument();
  });
});
