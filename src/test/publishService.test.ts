import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  neq: vi.fn(),
  maybeSingle: vi.fn(),
  single: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  uploadMedia: vi.fn(),
  publicMediaUrl: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: mocks.from,
  },
}));

vi.mock("@/lib/cmsApi", () => ({
  uploadMedia: mocks.uploadMedia,
  publicMediaUrl: mocks.publicMediaUrl,
}));

import {
  publishPost,
  updateExistingPost,
  uploadImage,
  slugify,
} from "@/lib/publishService";

import type { Article } from "@/types/post";

const NOW = "2026-12-17T10:00:00.000Z";
const FUTURE = "2027-01-01T10:00:00.000Z";
const PAST = "2026-12-01T10:30:45.000Z";

const article: Partial<Article> = {
  title: "Python Programming Guide",
  content: "<p>Learn Python programming from scratch.</p>",
  category: "Technology",
  excerpt: "A complete Python guide.",
  tags: ["Python", "Programming"],
};

const existing = {
  id: "article-123",
  slug: "python-programming-guide",
  image: "https://example.com/cover.png",
  status: "published",
  publish_date: PAST,
};

describe("Article publishing lifecycle", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));

    const builder = {
      select: mocks.select,
      eq: mocks.eq,
      neq: mocks.neq,
      maybeSingle: mocks.maybeSingle,
      single: mocks.single,
      insert: mocks.insert,
      update: mocks.update,
    };

    mocks.from.mockReturnValue(builder);
    mocks.select.mockReturnValue(builder);
    mocks.eq.mockReturnValue(builder);
    mocks.neq.mockReturnValue(builder);
    mocks.insert.mockReturnValue(builder);
    mocks.update.mockReturnValue(builder);

    mocks.maybeSingle.mockResolvedValue({
      data: null,
      error: null,
    });

    mocks.single.mockResolvedValue({
      data: existing,
      error: null,
    });

    mocks.uploadMedia.mockResolvedValue({
      id: "media-123",
    });

    mocks.publicMediaUrl.mockReturnValue(
      "https://example.com/new-cover.png"
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("generates a valid article slug", () => {
    expect(
      slugify(" Python Programming Guide! ")
    ).toBe("python-programming-guide");
  });

  it("creates a draft by default", async () => {
    const result = await publishPost(article);

    expect(result.success).toBe(true);

    expect(mocks.insert).toHaveBeenCalledWith([
      expect.objectContaining({
        status: "draft",
        publish_date: null,
        views: 0,
      }),
    ]);
  });

  it("publishes an article immediately", async () => {
    const result = await publishPost({
      ...article,
      status: "published",
    });

    expect(result.success).toBe(true);

    expect(mocks.insert).toHaveBeenCalledWith([
      expect.objectContaining({
        status: "published",
        publish_date: NOW,
      }),
    ]);
  });

  it("schedules a future article", async () => {
    const result = await publishPost({
      ...article,
      status: "scheduled",
      publish_date: FUTURE,
    });

    expect(result.success).toBe(true);

    expect(mocks.insert).toHaveBeenCalledWith([
      expect.objectContaining({
        status: "scheduled",
        publish_date: FUTURE,
      }),
    ]);
  });

  it("rejects scheduling without a date", async () => {
    const result = await publishPost({
      ...article,
      status: "scheduled",
    });

    expect(result.success).toBe(false);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects a new schedule in the past", async () => {
    const result = await publishPost({
      ...article,
      status: "scheduled",
      publish_date: PAST,
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain("future");
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects future dates with published status", async () => {
    const result = await publishPost({
      ...article,
      status: "published",
      publish_date: FUTURE,
    });

    expect(result.success).toBe(false);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects invalid publication dates", async () => {
    const result = await publishPost({
      ...article,
      status: "published",
      publish_date: "invalid-date",
    });

    expect(result.success).toBe(false);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects an empty title", async () => {
    const result = await publishPost({
      ...article,
      title: " ",
    });

    expect(result.success).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("rejects empty content", async () => {
    const result = await publishPost({
      ...article,
      content: "",
    });

    expect(result.success).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("generates a unique slug when a collision occurs", async () => {
    mocks.maybeSingle
      .mockResolvedValueOnce({
        data: { id: "existing-post" },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: null,
      });

    const result = await publishPost(article);

    expect(result.success).toBe(true);

    expect(mocks.insert).toHaveBeenCalledWith([
      expect.objectContaining({
        slug: "python-programming-guide-1",
      }),
    ]);
  });

  it("stops publishing when slug verification fails", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: null,
      error: { message: "Connection failed" },
    });

    const result = await publishPost(article);

    expect(result.success).toBe(false);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("reports database insert failures", async () => {
    mocks.single.mockResolvedValue({
      data: null,
      error: { message: "Insert denied" },
    });

    const result = await publishPost(article);

    expect(result.success).toBe(false);
    expect(result.message).toContain("Insert denied");
  });

  it("updates an existing article", async () => {
    const result = await updateExistingPost(
      existing.id,
      {
        ...article,
        title: "Updated Python Guide",
        status: "published",
        publish_date: PAST,
      }
    );

    expect(result.success).toBe(true);

    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Updated Python Guide",
        slug: existing.slug,
      })
    );

    expect(mocks.neq).toHaveBeenCalledWith(
      "id",
      existing.id
    );
  });

  it("preserves an explicitly supplied publication timestamp", async () => {
    const result = await updateExistingPost(
      existing.id,
      {
        ...article,
        status: "published",
        publish_date: PAST,
      }
    );

    expect(result.success).toBe(true);

    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        publish_date: PAST,
      })
    );
  });

  it("preserves the existing cover when image is omitted", async () => {
    const result = await updateExistingPost(
      existing.id,
      article
    );

    expect(result.success).toBe(true);

    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        image: existing.image,
      })
    );
  });

  it("removes an existing cover image", async () => {
    const result = await updateExistingPost(
      existing.id,
      {
        ...article,
        image: "",
      }
    );

    expect(result.success).toBe(true);

    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        image: null,
      })
    );
  });

  it("uploads a replacement cover image", async () => {
    const file = new File(
      ["mock image bytes"],
      "cover.png",
      { type: "image/png" }
    );

    const result = await updateExistingPost(
      existing.id,
      article,
      file
    );

    expect(result.success).toBe(true);

    expect(mocks.uploadMedia).toHaveBeenCalledWith(
      file,
      "blog-images",
      expect.any(Function)
    );

    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        image: "https://example.com/new-cover.png",
      })
    );
  });

  it("rejects unsupported image types", async () => {
    const file = new File(
      ["invalid"],
      "document.pdf",
      { type: "application/pdf" }
    );

    await expect(uploadImage(file)).rejects.toThrow(
      "Invalid file type"
    );

    expect(mocks.uploadMedia).not.toHaveBeenCalled();
  });

  it("rejects empty image files", async () => {
    const file = new File(
      [],
      "empty.png",
      { type: "image/png" }
    );

    await expect(uploadImage(file)).rejects.toThrow(
      "empty"
    );
  });

  it("rejects images larger than 5 MB", async () => {
    const file = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      "large.png",
      { type: "image/png" }
    );

    await expect(uploadImage(file)).rejects.toThrow(
      "5MB"
    );
  });

  it("allows editing an unchanged past scheduled date", async () => {
    mocks.single.mockResolvedValue({
      data: {
        ...existing,
        status: "scheduled",
        publish_date: PAST,
      },
      error: null,
    });

    const result = await updateExistingPost(
      existing.id,
      {
        ...article,
        status: "scheduled",
        publish_date: PAST,
      }
    );

    expect(result.success).toBe(true);

    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "scheduled",
        publish_date: PAST,
      })
    );
  });

  it("rejects updates when the article is inaccessible", async () => {
    mocks.single.mockResolvedValue({
      data: null,
      error: { message: "Access denied" },
    });

    const result = await updateExistingPost(
      existing.id,
      article
    );

    expect(result.success).toBe(false);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});