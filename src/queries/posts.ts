import { supabase } from "@/lib/supabase";
import type { Article } from "@/types/post";
import { safeQuery } from "@/lib/db";
import { preferredArticleSlugs } from "@/lib/seo";

// Remove content and heavy seo fields to speed up UI
const CARD_PROJECTION = "id, title, slug, excerpt, category, publish_date, image, views, status, featured, created_at, tags";
export const ARTICLE_PROJECTION = `${CARD_PROJECTION}, content, seo_description, seo_title, seo_keywords`;

export type PostCursor = Pick<Article, "publish_date" | "id">;

export async function getPublishedPosts(
  cursor?: PostCursor | null,
  limit: number = 10, 
  categoryFilter?: string | null, 
  tagFilter?: string | null, 
  search?: string | null
) {
  const now = new Date().toISOString();
  let query = supabase
    .from("posts")
    .select(CARD_PROJECTION)
    .eq("status", "published")
    .or("deleted.is.null,deleted.is.false")
    .lte("publish_date", now)
    .order("publish_date", { ascending: false })
    .order("id")
    .limit(limit);

  if (cursor) {
    const date = cursor.publish_date instanceof Date ? cursor.publish_date.toISOString() : cursor.publish_date;
    query = query.or(`publish_date.lt.${date},and(publish_date.eq.${date},id.gt.${cursor.id})`);
  }

  if (categoryFilter) {
    query = query.eq("category", categoryFilter);
  }

  if (search) {
    const pattern = JSON.stringify(`%${search}%`);
    query = query.or(`title.ilike.${pattern},excerpt.ilike.${pattern},category.ilike.${pattern}`);
  }

  if (tagFilter) {
    query = query.filter("tags", "cs", `{${JSON.stringify(tagFilter)}}`);
  }

  const { data, error } = await query.returns<Article[]>();
  if (error) throw new Error(error.message);
  return data;
}

export async function getFeaturedPosts() {
  const now = new Date().toISOString();
  const query = supabase
    .from("posts")
    .select(CARD_PROJECTION)
    .eq("status", "published")
    .eq("featured", true)
    .lte("publish_date", now)
    .order("publish_date", { ascending: false })
    .limit(3);

  const { success, data } = await safeQuery<Article[]>(query);
  return success ? (data || []) : [];
}

export async function getTrendingPosts(limit: number = 5) {
  const now = new Date().toISOString();
  const query = supabase
    .from("posts")
    .select(CARD_PROJECTION)
    .eq("status", "published")
    .lte("publish_date", now)
    .order("views", { ascending: false })
    .limit(limit);

  const { success, data } = await safeQuery<Article[]>(query);
  return success ? (data || []) : [];
}

export async function getPostBySlug(slug: string) {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("posts")
    .select(ARTICLE_PROJECTION)
    .eq("slug", slug)
    .eq("status", "published")
    .or("deleted.is.null,deleted.is.false")
    .lte("publish_date", now)
    .maybeSingle<Article>();

  if (error) throw new Error(error.message);
  const preferredSlug = preferredArticleSlugs[slug];
  if (!data || !preferredSlug) return data;

  const { data: preferred } = await supabase
    .from("posts")
    .select("slug")
    .eq("slug", preferredSlug)
    .eq("title", data.title)
    .eq("status", "published")
    .or("deleted.is.null,deleted.is.false")
    .lte("publish_date", now)
    .maybeSingle();

  return preferred ? { ...data, canonicalSlug: preferred.slug } : data;
}

export async function getRelatedPosts(category: string, currentId: string, limit: number = 3) {
  const now = new Date().toISOString();
  const query = supabase
    .from("posts")
    .select(CARD_PROJECTION)
    .eq("status", "published")
    .eq("category", category)
    .lte("publish_date", now)
    .neq("id", currentId)
    .limit(limit);

  const { success, data } = await safeQuery<Article[]>(query);
  return success ? (data || []) : [];
}
