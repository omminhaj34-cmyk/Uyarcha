import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import ArticleCard from "@/components/ArticleCard";
import { buildSupabaseSrcSet, imageAltFallback } from "@/lib/imageUtils";
import type { Article } from "@/types/post";

const sampleArticle: Article = {
  id: "art-1",
  slug: "perf-article",
  title: "",
  content: "<p>Content</p>",
  excerpt: "Summary",
  category: "Engineering",
  image: "https://example.supabase.co/storage/v1/object/public/blog-images/hero.jpg",
  author: "Uyarcha Team",
  status: "published",
  deleted: false,
  featured: false,
  views: 10,
  tags: ["Performance"],
  publish_date: "2026-12-01T00:00:00Z",
  created_at: "2026-12-01T00:00:00Z",
};

describe("Performance images, srcset, dimensions, and alt fallbacks", () => {
  it("builds Supabase render srcset candidates and leaves external non-Supabase URLs untouched", () => {
    const srcSet = buildSupabaseSrcSet(
      "https://wegmsnuotmcdgqudhpov.supabase.co/storage/v1/object/public/blog-images/cover.webp",
      [400, 800, 1200],
      "cover",
    );

    expect(srcSet).toContain(
      "https://wegmsnuotmcdgqudhpov.supabase.co/storage/v1/render/image/public/blog-images/cover.webp?width=400&resize=cover&quality=75 400w",
    );
    expect(srcSet).toContain("800w");
    expect(srcSet).toContain("1200w");
    expect(buildSupabaseSrcSet("https://cdn.example.com/photo.jpg")).toBeUndefined();
  });

  it("provides descriptive alt fallbacks and explicit dimensions + lazy loading on ArticleCard", () => {
    expect(imageAltFallback("   ", "Fallback alt")).toBe("Fallback alt");
    expect(imageAltFallback("Valid Title", "Fallback alt")).toBe("Valid Title");

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ArticleCard article={sampleArticle} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const img = screen.getByRole("img", { name: "Article cover image" });
    expect(img).toHaveAttribute("width", "600");
    expect(img).toHaveAttribute("height", "338");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("decoding", "async");
    expect(img.getAttribute("srcset")).toContain("400w");
  });
});
