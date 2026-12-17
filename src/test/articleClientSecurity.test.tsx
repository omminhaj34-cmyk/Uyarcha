import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";

import {
  MemoryRouter,
  Routes,
  Route,
} from "react-router-dom";

import { HelmetProvider } from "react-helmet-async";
import type { ReactNode } from "react";

import ArticlePage from "@/pages/ArticlePage";

const mocks = vi.hoisted(() => ({
  getPostBySlug: vi.fn(),
  incrementViews: vi.fn(),
  getRelatedPosts: vi.fn(),
}));

vi.mock("@/queries/posts", () => ({
  getPostBySlug: mocks.getPostBySlug,
  getPublishedPosts: vi.fn(),
  getFeaturedPosts: vi.fn(),
  getTrendingPosts: vi.fn(),
  getRelatedPosts: mocks.getRelatedPosts,
  getNextPostCursor: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  calculateReadTime: () => "2 min read",
  incrementViews: mocks.incrementViews,
  getRelatedPosts: mocks.getRelatedPosts,
}));

vi.mock("@/lib/supabase", () => ({
  getImageUrl: (image: string) => image,
}));

vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

vi.mock("@/components/Sidebar", () => ({
  default: () => null,
}));

vi.mock("@/components/ArticleCard", () => ({
  default: () => null,
}));

const article = {
  id: "protected-article",
  slug: "protected-article",
  title: "Protected Article",
  content: "<p>Valid article content</p>",
  excerpt: "Article description",
  category: "Technology",
  image: "/placeholder.svg",
  author: "Uyarcha",
  status: "published",
  views: 0,
  tags: [],
  featured: false,
  deleted: false,
  created_at: "2026-12-17T00:00:00Z",
  publish_date: "2026-12-17T00:00:00Z",
};

const oversized =
  "<p>" + "a".repeat(500001) + "</p>";

const nested =
  "<div>".repeat(110) +
  "Nested article content" +
  "</div>".repeat(110);

const clients: QueryClient[] = [];

function renderArticle(content: string) {
  mocks.getPostBySlug.mockResolvedValue({
    ...article,
    content,
  });

  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
        refetchOnWindowFocus: false,
      },
    },
  });

  clients.push(client);

  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter
          initialEntries={[
            "/article/protected-article/",
          ]}
        >
          <Routes>
            <Route
              path="/article/:slug/"
              element={<ArticlePage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

async function expectUnavailable() {
  expect(
    await screen.findByText(
      "This article is temporarily unavailable. Please try again later.",
    ),
  ).toBeVisible();

  expect(
    document.querySelector("[data-article-content]"),
  ).toBeNull();
}

describe("Article client resource protection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sessionStorage.clear();

    mocks.getRelatedPosts.mockResolvedValue([]);
    mocks.incrementViews.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();

    clients.forEach((client) => client.clear());
    clients.length = 0;

    sessionStorage.clear();
  });

  it("rejects oversized article content", async () => {
    renderArticle(oversized);

    await expectUnavailable();
  });

  it("rejects excessively nested article content", async () => {
    renderArticle(nested);

    await expectUnavailable();
  });

  it("prevents indexing when article content is rejected", async () => {
    renderArticle(oversized);

    await expectUnavailable();

    await waitFor(() => {
      expect(
        document.head.querySelector('meta[name="robots"]'),
      ).toHaveAttribute("content", "noindex, follow");
    });
  });

  it("retries the article request when requested", async () => {
    renderArticle(oversized);

    await expectUnavailable();

    fireEvent.click(
      screen.getByRole("button", {
        name: /try again/i,
      }),
    );

    await waitFor(() => {
      expect(
        mocks.getPostBySlug,
      ).toHaveBeenCalledTimes(2);
    });
  });

  it("does not increment views for rejected content", async () => {
    renderArticle(oversized);

    await expectUnavailable();

    expect(
      mocks.incrementViews,
    ).not.toHaveBeenCalled();

    expect(
      sessionStorage.getItem("viewed_protected-article"),
    ).toBeNull();
  });

  it("does not request related posts for rejected content", async () => {
    renderArticle(nested);

    await expectUnavailable();

    expect(
      mocks.getRelatedPosts,
    ).not.toHaveBeenCalled();
  });

  it("preserves valid Malayalam article content", async () => {
    const text = "മലയാളം പഠന കുറിപ്പുകൾ";

    renderArticle(`<p>${text}</p>`);

    expect(
      await screen.findByText(text),
    ).toBeVisible();

    expect(
      document.querySelector("[data-article-content]"),
    ).toHaveTextContent(text);

    await waitFor(() => {
      expect(
        mocks.incrementViews,
      ).toHaveBeenCalledWith(article.id);

      expect(
        mocks.getRelatedPosts,
      ).toHaveBeenCalledWith(
        article.category,
        article.id,
      );
    });
  });

  it("recovers after retrying rejected article content", async () => {
    renderArticle(oversized);

    await expectUnavailable();

    mocks.getPostBySlug.mockResolvedValue({
      ...article,
      content: "<p>Recovered article content</p>",
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: /try again/i,
      }),
    );

    expect(
      await screen.findByText(
        "Recovered article content",
      ),
    ).toBeVisible();

    await waitFor(() => {
      expect(
        document.head.querySelector('meta[name="robots"]'),
      ).toBeNull();

      expect(
        mocks.incrementViews,
      ).toHaveBeenCalledTimes(1);

      expect(
        mocks.getRelatedPosts,
      ).toHaveBeenCalledTimes(1);
    });
  });
});