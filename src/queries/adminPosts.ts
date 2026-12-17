import { supabase } from "@/lib/supabase";
import type { Article } from "@/types/post";

const ADMIN_LIST_PROJECTION =
  "id, title, slug, image, category, status, featured, views, publish_date, created_at";

const ADMIN_CONTENT_PROJECTION =
  "content, excerpt, author, seo_title, seo_description, seo_keywords, tags";

const PAGE_SIZE = 100;

// ============================================================
// ADMIN ARTICLE LIST
// ============================================================

export async function getAllAdminPosts(): Promise<
  Partial<Article>[]
> {
  const posts: Partial<Article>[] = [];

  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("posts")
      .select(ADMIN_LIST_PROJECTION)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1)
      .returns<Partial<Article>[]>();

    if (error) {
      console.error("Admin article query failed:", error);

      throw new Error(
        error.message || "Failed to fetch articles.",
      );
    }

    const rows = data ?? [];

    posts.push(...rows);

    if (rows.length < PAGE_SIZE) {
      break;
    }

    offset += rows.length;
  }

  return posts;
}

// ============================================================
// LOAD COMPLETE ARTICLE CONTENT
// ============================================================

export async function getPostContentForAdmin(
  id: string,
) {
  if (!id?.trim()) {
    throw new Error("Article ID is required.");
  }

  const { data, error } = await supabase
    .from("posts")
    .select(ADMIN_CONTENT_PROJECTION)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Article content loading failed:", error);

    throw new Error(
      error.message || "Failed to load article content.",
    );
  }

  if (!data) {
    throw new Error(
      "Article not found or access denied.",
    );
  }

  return data;
}

// ============================================================
// COMPLETE ARTICLE JSON EXPORT
// ============================================================

export async function exportAllAdminPosts() {
  const posts = [];

  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("posts")
      .select("*")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      console.error("Article export failed:", error);

      throw new Error(
        error.message || "Failed to export articles.",
      );
    }

    const rows = data ?? [];

    posts.push(...rows);

    if (rows.length < PAGE_SIZE) {
      break;
    }

    offset += rows.length;
  }

  return posts;
}