import {
  studyRead,
  type PagesContext,
} from "./pages";

import {
  PUBLIC_POST_STATUSES,
  type Article,
} from "../../src/types/post";

import {
  preferredArticleSlugs,
} from "../../src/lib/seo";

const CARD_COLUMNS =
  "id,title,slug,excerpt,category,publish_date,image,views,status,featured,created_at,tags";

const ARTICLE_COLUMNS =
  `${CARD_COLUMNS},content,seo_description,seo_title,seo_keywords`;

// Public article visibility rules
function publicationFilters() {
  return {
    status: `in.(${PUBLIC_POST_STATUSES.join(",")})`,
    or: "(deleted.is.null,deleted.is.false)",
    publish_date: `lte.${new Date().toISOString()}`,
  };
}

// Read a single published article
export async function readPublicArticle(
  context: PagesContext,
  slug: string,
): Promise<Article | undefined> {
  const filters = publicationFilters();

  const params = {
    ...filters,
    slug: `eq.${slug}`,
    select: `${ARTICLE_COLUMNS},author`,
    limit: "1",
  };

  let post: Article | undefined;

  try {
    const { data } = await studyRead<Article[]>(
      context.env,
      "posts",
      params,
    );

    post = data[0];
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes("42703")
    ) {
      throw error;
    }

    const { data } = await studyRead<Article[]>(
      context.env,
      "posts",
      {
        ...params,
        select: ARTICLE_COLUMNS,
      },
    );

    post = data[0];
  }

  if (!post) {
    return undefined;
  }

  const preferredSlug = preferredArticleSlugs[slug];

  if (!preferredSlug || preferredSlug === slug) {
    return post;
  }

  try {
    const { data } = await studyRead<
      Array<{ slug: string }>
    >(
      context.env,
      "posts",
      {
        ...filters,
        select: "slug",
        slug: `eq.${preferredSlug}`,
        title: `eq.${post.title}`,
        limit: "1",
      },
    );

    const preferred = data[0];

    if (preferred) {
      return {
        ...post,
        canonicalSlug: preferred.slug,
      };
    }
  } catch {
    // Preserve the original canonical if lookup fails.
  }

  return post;
}

// Read latest published articles
export async function readPublicPosts(
  context: PagesContext,
  limit = 10,
  offset = 0,
): Promise<Article[]> {
  const { data } = await studyRead<Article[]>(
    context.env,
    "posts",
    {
      ...publicationFilters(),
      select: CARD_COLUMNS,
      order: "publish_date.desc,id.asc",
      limit: String(limit),
      offset: String(offset),
    },
  );

  return data;
}

// Read featured articles
export async function readFeaturedPosts(
  context: PagesContext,
  limit = 3,
): Promise<Article[]> {
  const { data } = await studyRead<Article[]>(
    context.env,
    "posts",
    {
      ...publicationFilters(),
      select: CARD_COLUMNS,
      featured: "eq.true",
      order: "publish_date.desc,id.asc",
      limit: String(limit),
    },
  );

  return data;
}

// Read trending articles
export async function readTrendingPosts(
  context: PagesContext,
  limit = 4,
): Promise<Article[]> {
  const { data } = await studyRead<Article[]>(
    context.env,
    "posts",
    {
      ...publicationFilters(),
      select: CARD_COLUMNS,
      order: "views.desc.nullslast,id.asc",
      limit: String(limit),
    },
  );

  return data;
}

// Read dynamic homepage articles
export async function readHomePosts(
  context: PagesContext,
) {
  const [featured, latest, trending] =
    await Promise.all([
      readFeaturedPosts(context, 3),
      readPublicPosts(context, 10),
      readTrendingPosts(context, 4),
    ]);

  return {
    featured,
    latest,
    trending,
  };
}

// Dynamic blog filters
export interface BlogFilters {
  category?: string | null;
  tag?: string | null;
  search?: string | null;
}

// Read filtered blog articles
export async function readBlogPosts(
  context: PagesContext,
  filters: BlogFilters = {},
): Promise<Article[]> {
  // Reuse the working homepage query for unfiltered requests
  if (
    !filters.category &&
    !filters.tag &&
    !filters.search
  ) {
    return readPublicPosts(context, 10, 0);
  }

  const params: Record<string, string> = {
    ...publicationFilters(),
    select: CARD_COLUMNS,
    order: "publish_date.desc,id.asc",
    limit: "10",
    offset: "0",
  };

  // Category filtering
  if (filters.category) {
    params.category = `eq.${filters.category}`;
  }

  // Tag filtering
  if (filters.tag) {
    params.tags =
      `cs.{${JSON.stringify(filters.tag)}}`;
  }

  // Search filtering
  if (filters.search) {
    const pattern = JSON.stringify(
      `%${filters.search}%`,
    );

    delete params.or;

    params.and =
      `(or(deleted.is.null,deleted.is.false),or(title.ilike.${pattern},excerpt.ilike.${pattern},category.ilike.${pattern}))`;
  }

  const { data } = await studyRead<Article[]>(
    context.env,
    "posts",
    params,
  );

  return data;
}
// Public article sitemap projection
export interface SitemapPost {
  id: string;
  slug: string;
  title: string;
}

// Read all currently public articles for the sitemap
export async function readSitemapPosts(
  context: PagesContext,
): Promise<SitemapPost[]> {
  const filters = publicationFilters();
  const batchSize = 500;
  const posts: SitemapPost[] = [];

  let offset = 0;

  while (true) {
    const { data } = await studyRead<SitemapPost[]>(
      context.env,
      "posts",
      {
        ...filters,
        select: "id,slug,title",
        order: "id.asc",
        limit: String(batchSize),
        offset: String(offset),
      },
    );

    posts.push(...data);

    if (data.length < batchSize) {
      break;
    }

    offset += data.length;

    if (offset >= 50000) {
      throw new Error(
        "Article sitemap requires pagination.",
      );
    }
  }

  const postsBySlug = new Map(
    posts.map((post) => [post.slug, post]),
  );

  return posts.filter((post) => {
    const preferredSlug =
      preferredArticleSlugs[post.slug];

    if (!preferredSlug || preferredSlug === post.slug) {
      return true;
    }

    const preferred = postsBySlug.get(preferredSlug);

    return !preferred || preferred.title !== post.title;
  });
}