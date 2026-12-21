import {
  authorSlug,
  DEFAULT_ARTICLE_AUTHOR,
  DEFAULT_ARTICLE_AUTHOR_BIO,
  type AuthorProfile,
} from "@/lib/siteConfig";
import { supabase } from "@/lib/supabase";
import { PUBLIC_POST_STATUSES, type Article } from "@/types/post";

const AUTHOR_CARD_COLUMNS =
  "id, title, slug, excerpt, category, publish_date, image, views, status, featured, created_at, tags, author";

const BASE_AUTHOR_CARD_COLUMNS =
  "id, title, slug, excerpt, category, publish_date, image, views, status, featured, created_at, tags";

export async function getAuthorBySlug(
  slug: string,
  defaultAuthorName: string = DEFAULT_ARTICLE_AUTHOR,
): Promise<AuthorProfile | null> {
  const cleanSlug = authorSlug(slug);

  const { data, error } = await supabase
    .from("authors")
    .select("id, slug, name, role, bio, avatar_url, website_url")
    .eq("slug", cleanSlug)
    .maybeSingle<AuthorProfile>();

  if (!error && data) {
    return data;
  }

  if (
    error &&
    error.code !== "PGRST205" &&
    error.code !== "42P01"
  ) {
    console.warn("Author profile lookup fallback:", error.message);
  }

  const posts = await getPostsByAuthorSlug(cleanSlug, defaultAuthorName);
  if (posts.length > 0) {
    const matchedName =
      posts.find((post) => post.author?.trim())?.author?.trim() || defaultAuthorName;
    return {
      slug: cleanSlug,
      name: matchedName,
      role: cleanSlug === authorSlug(defaultAuthorName) ? "Editorial & Engineering Team" : "Contributor",
      bio: DEFAULT_ARTICLE_AUTHOR_BIO,
    };
  }

  if (cleanSlug === authorSlug(defaultAuthorName)) {
    return {
      slug: cleanSlug,
      name: defaultAuthorName,
      role: "Editorial & Engineering Team",
      bio: DEFAULT_ARTICLE_AUTHOR_BIO,
    };
  }

  return null;
}

export async function getPostsByAuthorSlug(
  slug: string,
  defaultAuthorName: string = DEFAULT_ARTICLE_AUTHOR,
): Promise<Article[]> {
  const cleanSlug = authorSlug(slug);
  const now = new Date().toISOString();

  let response = await supabase
    .from("posts")
    .select(AUTHOR_CARD_COLUMNS)
    .in("status", PUBLIC_POST_STATUSES)
    .or("deleted.is.null,deleted.is.false")
    .lte("publish_date", now)
    .order("publish_date", { ascending: false })
    .order("id", { ascending: true })
    .limit(100)
    .returns<Article[]>();

  if (response.error?.code === "42703" && /\bauthor\b/.test(response.error.message)) {
    response = await supabase
      .from("posts")
      .select(BASE_AUTHOR_CARD_COLUMNS)
      .in("status", PUBLIC_POST_STATUSES)
      .or("deleted.is.null,deleted.is.false")
      .lte("publish_date", now)
      .order("publish_date", { ascending: false })
      .order("id", { ascending: true })
      .limit(100)
      .returns<Article[]>();
  }

  if (response.error) {
    throw new Error(response.error.message);
  }

  return (response.data ?? []).filter(
    (post) => authorSlug(post.author?.trim() || defaultAuthorName) === cleanSlug,
  );
}
