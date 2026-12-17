import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
} from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  order: vi.fn(),
  range: vi.fn(),
  returns: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: mocks.from,
  },
}));

import {
  getAllAdminPosts,
  getPostContentForAdmin,
  exportAllAdminPosts,
} from "@/queries/adminPosts";

const article = {
  id: "article-123",
  title: "Python Programming Guide",
  slug: "python-programming-guide",
  status: "draft",
  category: "Technology",
  content: "<p>Complete article content.</p>",
  excerpt: "Python guide",
  author: "Uyarcha Editorial",
  tags: ["Python", "Programming"],
  seo_title: "Python Guide",
  seo_description: "Learn Python programming",
  seo_keywords: "python, programming",
  image: "https://example.com/cover.png",
  views: 10,
  featured: false,
  publish_date: null,
  created_at: "2026-12-17T10:00:00Z",
};

const makeRows = (count: number, offset = 0) =>
  Array.from({ length: count }, (_, index) => ({
    ...article,
    id: `article-${offset + index}`,
    slug: `article-${offset + index}`,
  }));

describe("Admin article queries", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    const builder = {
      select: mocks.select,
      order: mocks.order,
      range: mocks.range,
      returns: mocks.returns,
      eq: mocks.eq,
      maybeSingle: mocks.maybeSingle,
    };

    mocks.from.mockReturnValue(builder);
    mocks.select.mockReturnValue(builder);
    mocks.order.mockReturnValue(builder);
    mocks.range.mockReturnValue(builder);
    mocks.eq.mockReturnValue(builder);

    mocks.returns.mockResolvedValue({
      data: [article],
      error: null,
    });

    mocks.maybeSingle.mockResolvedValue({
      data: article,
      error: null,
    });
  });

  it("retrieves admin articles", async () => {
    const result = await getAllAdminPosts();

    expect(result).toEqual([article]);
    expect(mocks.from).toHaveBeenCalledWith("posts");
  });

  it("uses the lightweight article list projection", async () => {
    await getAllAdminPosts();

    expect(mocks.select).toHaveBeenCalledWith(
      "id, title, slug, image, category, status, featured, views, publish_date, created_at"
    );
  });

  it("returns an empty list when no articles exist", async () => {
    mocks.returns.mockResolvedValue({
      data: [],
      error: null,
    });

    expect(await getAllAdminPosts()).toEqual([]);
  });

  it("handles null database results", async () => {
    mocks.returns.mockResolvedValue({
      data: null,
      error: null,
    });

    expect(await getAllAdminPosts()).toEqual([]);
  });

  it("retrieves more than 100 articles using pagination", async () => {
    mocks.returns
      .mockResolvedValueOnce({
        data: makeRows(100),
        error: null,
      })
      .mockResolvedValueOnce({
        data: makeRows(25, 100),
        error: null,
      });

    const result = await getAllAdminPosts();

    expect(result).toHaveLength(125);

    expect(mocks.range).toHaveBeenNthCalledWith(
      1, 0, 99
    );

    expect(mocks.range).toHaveBeenNthCalledWith(
      2, 100, 199
    );

    expect(new Set(result.map(row => row.id)).size)
      .toBe(125);
  });

  it("stops pagination after an empty final page", async () => {
    mocks.returns
      .mockResolvedValueOnce({
        data: makeRows(100),
        error: null,
      })
      .mockResolvedValueOnce({
        data: [],
        error: null,
      });

    const result = await getAllAdminPosts();

    expect(result).toHaveLength(100);
    expect(mocks.range).toHaveBeenCalledTimes(2);
  });

  it("reports database errors instead of returning an empty list", async () => {
    mocks.returns.mockResolvedValue({
      data: null,
      error: { message: "Database unavailable" },
    });

    await expect(getAllAdminPosts()).rejects.toThrow(
      "Database unavailable"
    );
  });

  it("rejects partial results when pagination fails", async () => {
    mocks.returns
      .mockResolvedValueOnce({
        data: makeRows(100),
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: "Page request failed" },
      });

    await expect(getAllAdminPosts()).rejects.toThrow(
      "Page request failed"
    );
  });

  it("loads complete article content", async () => {
    const result = await getPostContentForAdmin(
      article.id
    );

    expect(result.content).toBe(article.content);
    expect(result.tags).toEqual(article.tags);

    expect(mocks.eq).toHaveBeenCalledWith(
      "id",
      article.id
    );
  });

  it("requests article content and SEO metadata", async () => {
    await getPostContentForAdmin(article.id);

    expect(mocks.select).toHaveBeenCalledWith(
      "content, excerpt, author, seo_title, seo_description, seo_keywords, tags"
    );
  });

  it("rejects an empty article ID", async () => {
    await expect(
      getPostContentForAdmin(" ")
    ).rejects.toThrow("Article ID is required");

    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("reports inaccessible or missing articles", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: null,
      error: null,
    });

    await expect(
      getPostContentForAdmin(article.id)
    ).rejects.toThrow(
      "Article not found or access denied"
    );
  });

  it("reports article loading errors", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: null,
      error: { message: "Permission denied" },
    });

    await expect(
      getPostContentForAdmin(article.id)
    ).rejects.toThrow("Permission denied");
  });

  it("exports complete article records", async () => {
    mocks.range.mockResolvedValue({
      data: [article],
      error: null,
    });

    const result = await exportAllAdminPosts();

    expect(result).toEqual([article]);
    expect(mocks.select).toHaveBeenCalledWith("*");
  });

  it("preserves content and metadata during export", async () => {
    mocks.range.mockResolvedValue({
      data: [article],
      error: null,
    });

    const result = await exportAllAdminPosts();

    expect(result[0]).toEqual(
      expect.objectContaining({
        content: article.content,
        excerpt: article.excerpt,
        author: article.author,
        tags: article.tags,
        seo_title: article.seo_title,
        seo_description: article.seo_description,
        seo_keywords: article.seo_keywords,
        image: article.image,
        status: article.status,
      })
    );
  });

  it("exports more than 100 articles", async () => {
    mocks.range
      .mockResolvedValueOnce({
        data: makeRows(100),
        error: null,
      })
      .mockResolvedValueOnce({
        data: makeRows(50, 100),
        error: null,
      });

    const result = await exportAllAdminPosts();

    expect(result).toHaveLength(150);

    expect(mocks.range).toHaveBeenNthCalledWith(
      1, 0, 99
    );

    expect(mocks.range).toHaveBeenNthCalledWith(
      2, 100, 199
    );
  });

  it("exports an empty array when no articles exist", async () => {
    mocks.range.mockResolvedValue({
      data: [],
      error: null,
    });

    expect(await exportAllAdminPosts()).toEqual([]);
  });

  it("reports export failures", async () => {
    mocks.range.mockResolvedValue({
      data: null,
      error: { message: "Export denied" },
    });

    await expect(
      exportAllAdminPosts()
    ).rejects.toThrow("Export denied");
  });

  it("rejects incomplete exports when a later page fails", async () => {
    mocks.range
      .mockResolvedValueOnce({
        data: makeRows(100),
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: "Export interrupted" },
      });

    await expect(
      exportAllAdminPosts()
    ).rejects.toThrow("Export interrupted");
  });
});