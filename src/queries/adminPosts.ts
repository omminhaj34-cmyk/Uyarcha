import { supabase } from "@/lib/supabase";
import type { Article } from "@/types/post";
import { safeQuery } from "@/lib/db";

const ADMIN_LIST_PROJECTION = "id, title, slug, image, category, status, featured, views, publish_date, created_at";

export async function getAllAdminPosts(): Promise<Partial<Article>[]> {
  const query = supabase
    .from("posts")
    .select(ADMIN_LIST_PROJECTION)
    .order("created_at", { ascending: false })
    .returns<Partial<Article>[]>();

  const { data, error } = await query;
  if (error) {
     console.error("Admin Query Error:", error);
     throw new Error(error.message || "Failed to fetch admin posts");
  }
  return data || [];
}

export async function getPostContentForAdmin(id: string) {
    const query = supabase
      .from("posts")
      .select("content, excerpt, author, seo_title, seo_description, seo_keywords, tags")
      .eq("id", id)
      .maybeSingle();
    
    const { success, data } = await safeQuery<any>(query);
    if (!success) {
      // Resilient fallback in case optional SEO columns are pending migration
      const fallbackQuery = supabase
        .from("posts")
        .select("content, excerpt, seo_description")
        .eq("id", id)
        .maybeSingle();
      const fallbackRes = await safeQuery<any>(fallbackQuery);
      return fallbackRes.success ? fallbackRes.data : null;
    }
    return data || null;
}
