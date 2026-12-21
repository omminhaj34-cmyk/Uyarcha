import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
} from "vitest";

import { publicArticlePage } from "../../functions/_shared/articlePages";
import { readPublicArticle } from "../../functions/_shared/postQueries";
import type { PagesContext } from "../../functions/_shared/pages";
import type { Article } from "../types/post";

vi.mock("../../functions/_shared/postQueries", () => ({
  readPublicArticle: vi.fn(),
}));

const mockRead = vi.mocked(readPublicArticle);

const publishedArticle: Article = {
  id: "test-article-id",
  slug: "test-article",
  title: "Test Article",
  content: "<h2>Introduction</h2><p>Current article content.</p>",
  excerpt: "Learn about this test article.",
  category: "Technology",
  image: "https://example.com/cover.webp",
  author: "Uyarcha",
  status: "published",
  deleted: false,
  featured: false,
  views: 0,
  tags: [],
  publish_date: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
};

const template = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Uyarcha</title>
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8996208740213790" crossorigin="anonymous"></script>
</head>
<body>
  <div id="root"></div>
</body>
</html>`;

function createContext(
  path: string,
  method = "GET",
): PagesContext {
  return {
    request: new Request(
      `https://uyarcha.tech${path}`,
      { method },
    ),

    env: {
      ASSETS: {
        fetch: vi.fn(async input => {
          const url = new URL(String(input));

          if (url.pathname !== "/_notes-template") {
            return new Response("Not found", {
              status: 404,
            });
          }

          return new Response(template, {
            status: 200,
            headers: {
              "Content-Type": "text/html",
            },
          });
        }),
      },
    },
  };
}

describe("Public article routing", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  // Test 1: Published article response
  it("returns 200 for a published article", async () => {
    mockRead.mockResolvedValue(publishedArticle);

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expect(response.status).toBe(200);

    expect(
      response.headers.get("Cache-Control"),
    ).toBe("no-store");
  });

  // Test 2: Current article content
  it("renders current article content", async () => {
    mockRead.mockResolvedValue(publishedArticle);

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    const html = await response.text();

    expect(response.status).toBe(200);

    expect(html).toContain(
      "Current article content.",
    );

    expect(html).toContain(
      '<title data-rh="true">Test Article | Uyarcha</title>',
    );

    expect(html).toContain("data-article-content");
  });

  // Test 3: SEO metadata and duplication prevention
  it("renders SEO metadata and canonical URL", async () => {
    mockRead.mockResolvedValue(publishedArticle);

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    const html = await response.text();

    expect(response.status).toBe(200);

    expect(html).toContain(
      '<title data-rh="true">Test Article | Uyarcha</title>',
    );

    expect(html).toContain(
      'href="https://uyarcha.tech/article/test-article/"',
    );

    expect(html).toContain("BlogPosting");

    const document = new DOMParser()
      .parseFromString(html, "text/html");

    // Verify exactly one title
    expect(
      document.querySelectorAll("head title"),
    ).toHaveLength(1);

    // Verify exactly one canonical URL
    expect(
      document.querySelectorAll(
        'link[rel="canonical"]',
      ),
    ).toHaveLength(1);

    // Verify exactly one description
    expect(
      document.querySelectorAll(
        'meta[name="description"]',
      ),
    ).toHaveLength(1);

    // Verify exactly one Open Graph title
    expect(
      document.querySelectorAll(
        'meta[property="og:title"]',
      ),
    ).toHaveLength(1);

    // Verify BlogPosting and BreadcrumbList structured data scripts
    expect(
      document.querySelectorAll(
        'script[type="application/ld+json"]',
      ),
    ).toHaveLength(2);

    // Verify React Helmet metadata ownership
    expect(
      document
        .querySelector('link[rel="canonical"]')
        ?.getAttribute("data-rh"),
    ).toBe("true");
  });

  // Test 4: HTML sanitization
  it("removes unsafe article HTML", async () => {
    mockRead.mockResolvedValue({
      ...publishedArticle,
      content:
        '<p onclick="alert(1)">Safe content</p>' +
        '<script>alert(1)</script>',
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    const html = await response.text();

    expect(response.status).toBe(200);

    expect(html).toContain(
      "<p>Safe content</p>",
    );

    expect(html).not.toContain("onclick=");

    expect(html).not.toContain(
      "<script>alert(1)</script>",
    );
  });

  // Test 5: Dynamic CMS content
  it("renders updated content without static article HTML", async () => {
    mockRead.mockResolvedValue({
      ...publishedArticle,
      title: "Updated Article",
      content: "<p>Updated CMS content.</p>",
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    const html = await response.text();

    expect(response.status).toBe(200);

    expect(html).toContain("Updated Article");

    expect(html).toContain(
      "Updated CMS content.",
    );

    expect(html).not.toContain(
      "Current article content.",
    );
  });

  // Test 6: Deleted or unavailable article
  it("returns 404 for an unavailable article", async () => {
    mockRead.mockResolvedValue(undefined);

    const response = await publicArticlePage(
      createContext("/article/deleted-article/"),
    );

    expect(response.status).toBe(404);

    expect(
      response.headers.get("X-Robots-Tag"),
    ).toBe("noindex");

    expect(await response.text()).toContain(
      "Article not found",
    );
  });

  // Test 7: Database failure
  it("returns 503 when Supabase is unavailable", async () => {
    mockRead.mockRejectedValue(
      new Error("Database unavailable"),
    );

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expect(response.status).toBe(503);

    expect(
      response.headers.get("Retry-After"),
    ).toBe("60");
  });

  // Test 8: Canonical trailing-slash redirect
  it("redirects to the trailing-slash URL", async () => {
    mockRead.mockResolvedValue(publishedArticle);

    const response = await publicArticlePage(
      createContext("/article/test-article"),
    );

    expect(response.status).toBe(301);

    expect(
      response.headers.get("Location"),
    ).toBe("/article/test-article/");
  });

  // Test 9: HEAD request
  it("returns no response body for HEAD requests", async () => {
    mockRead.mockResolvedValue(publishedArticle);

    const response = await publicArticlePage(
      createContext(
        "/article/test-article/",
        "HEAD",
      ),
    );

    expect(response.status).toBe(200);

    expect(await response.text()).toBe("");
  });

  // Test 10: Unsupported HTTP methods
  it("rejects unsupported HTTP methods", async () => {
    const response = await publicArticlePage(
      createContext(
        "/article/test-article/",
        "POST",
      ),
    );

    expect(response.status).toBe(405);
  });

  // Test 11: Invalid article paths
  it("rejects invalid article paths", async () => {
    const response = await publicArticlePage(
      createContext("/article/invalid/nested/"),
    );

    expect(response.status).toBe(404);

    expect(mockRead).not.toHaveBeenCalled();
  });

  // Test 12: Missing HTML template
  it("returns 503 when the HTML template is unavailable", async () => {
    mockRead.mockResolvedValue(publishedArticle);

    const context = createContext(
      "/article/test-article/",
    );

    context.env.ASSETS.fetch = vi.fn(async () =>
      new Response("Not found", {
        status: 404,
      }),
    );

    const response = await publicArticlePage(
      context,
    );

    expect(response.status).toBe(503);
  });

  // Test 13: AdSense failure handling
  it("disables AdSense when settings are unavailable", async () => {
    mockRead.mockResolvedValue(publishedArticle);

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expect(response.status).toBe(200);

    expect(await response.text()).not.toContain(
      "adsbygoogle.js",
    );
  });
});

describe("Public article resource protection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const oversized = "<p>" + "a".repeat(500001) + "</p>";

  const nested =
    "<div>".repeat(110) +
    "Nested article content" +
    "</div>".repeat(110);

  function expectUnavailable(response: Response) {
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(response.headers.get("Retry-After")).toBe("60");
  }

  it("rejects oversized public article content", async () => {
    mockRead.mockResolvedValue({
      ...publishedArticle,
      content: oversized,
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expectUnavailable(response);
  });

  it("rejects excessively nested public article content", async () => {
    mockRead.mockResolvedValue({
      ...publishedArticle,
      content: nested,
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expectUnavailable(response);
  });

  it("returns an empty HEAD response for oversized content", async () => {
    mockRead.mockResolvedValue({
      ...publishedArticle,
      content: oversized,
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/", "HEAD"),
    );

    expectUnavailable(response);
    expect(await response.text()).toBe("");
  });

  it("returns an empty HEAD response for nested content", async () => {
    mockRead.mockResolvedValue({
      ...publishedArticle,
      content: nested,
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/", "HEAD"),
    );

    expectUnavailable(response);
    expect(await response.text()).toBe("");
  });

  it("does not expose rejected article content", async () => {
    const marker = "PRIVATE_REJECTED_CONTENT_MARKER";

    mockRead.mockResolvedValue({
      ...publishedArticle,
      content: oversized + marker,
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expectUnavailable(response);

    const html = await response.text();

    expect(html).not.toContain(marker);
    expect(html).not.toContain("adsbygoogle.js");
  });

  it("preserves valid Malayalam article content", async () => {
    const text = "മലയാളം പഠന കുറിപ്പുകൾ";

    mockRead.mockResolvedValue({
      ...publishedArticle,
      content: `<p>${text}</p>`,
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toContain(text);
  });

  it("preserves valid large article content", async () => {
    const text = "a".repeat(120000);

    mockRead.mockResolvedValue({
      ...publishedArticle,
      content: `<p>${text}</p>`,
    });

    const response = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toContain(text);
  });

  it("recovers after a rejected article request", async () => {
    mockRead
      .mockResolvedValueOnce({
        ...publishedArticle,
        content: oversized,
      })
      .mockResolvedValueOnce(publishedArticle);

    const rejected = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expectUnavailable(rejected);

    const recovered = await publicArticlePage(
      createContext("/article/test-article/"),
    );

    expect(recovered.status).toBe(200);

    expect(await recovered.text()).toContain(
      "Current article content.",
    );
  });
});
