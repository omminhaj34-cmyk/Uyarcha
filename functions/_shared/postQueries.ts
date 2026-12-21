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
import { dedupeHomeSections } from "../../src/lib/homeFeed";
import {
  authorSlug,
  DEFAULT_ARTICLE_AUTHOR,
  DEFAULT_ARTICLE_AUTHOR_BIO,
  type AuthorProfile,
} from "../../src/lib/siteConfig";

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

const AUTHOR_EMBED =
  "author_id,author_profile:authors(id,slug,name,role,bio,avatar_url,website_url)";

function isMissingSchemaMessage(error: unknown) {
  return error instanceof Error && /(?:42703|PGRST200|PGRST204)/.test(error.message);
}

// Read a single published article
export async function readPublicArticle(
  context: PagesContext,
  slug: string,
): Promise<Article | undefined> {
  const filters = publicationFilters();

  const selectCandidates = [
    `${ARTICLE_COLUMNS},author,updated_at,${AUTHOR_EMBED}`,
    `${ARTICLE_COLUMNS},author,updated_at`,
    `${ARTICLE_COLUMNS},author`,
    ARTICLE_COLUMNS,
  ];

  let post: Article | undefined;

  for (const select of selectCandidates) {
    try {
      const { data } = await studyRead<Article[]>(context.env, "posts", {
        ...filters,
        slug: `eq.${slug}`,
        select,
        limit: "1",
      });
      post = data[0];
      break;
    } catch (error) {
      if (!isMissingSchemaMessage(error) || select === ARTICLE_COLUMNS) {
        throw error;
      }
    }
  }

  if (post?.author_id && !post.author_profile) {
    try {
      const { data } = await studyRead<AuthorProfile[]>(context.env, "authors", {
        select: "id,slug,name,role,bio,avatar_url,website_url",
        id: `eq.${post.author_id}`,
        limit: "1",
      });
      if (data[0]) {
        post = { ...post, author_profile: data[0] };
      }
    } catch {
      // Fallback gracefully when authors table or row is unavailable
    }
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

// Read dynamic homepage articles from three distinct queries, deduplicated by ID
export async function readHomePosts(
  context: PagesContext,
) {
  const [featuredRaw, latestRaw, trendingRaw] =
    await Promise.all([
      readFeaturedPosts(context, 3),
      readPublicPosts(context, 12),
      readTrendingPosts(context, 8),
    ]);

  const { featured, latest, trending } = dedupeHomeSections({
    featured: featuredRaw,
    trending: trendingRaw,
    latest: latestRaw,
  });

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
  publish_date?: string | null;
  updated_at?: string | null;
}

// Read all currently public articles for the sitemap
export async function readSitemapPosts(
  context: PagesContext,
): Promise<SitemapPost[]> {
  const filters = publicationFilters();
  const batchSize = 500;
  const posts: SitemapPost[] = [];
  let includeUpdatedAt = true;

  let offset = 0;

  while (true) {
    let data: SitemapPost[];
    try {
      const res = await studyRead<SitemapPost[]>(
        context.env,
        "posts",
        {
          ...filters,
          select: includeUpdatedAt ? "id,slug,title,publish_date,updated_at" : "id,slug,title,publish_date",
          order: "id.asc",
          limit: String(batchSize),
          offset: String(offset),
        },
      );
      data = res.data;
    } catch (error) {
      if (includeUpdatedAt && error instanceof Error && error.message.includes("42703")) {
        includeUpdatedAt = false;
        continue;
      }
      throw error;
    }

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

export async function readPublicAuthorAndPosts(
  context: PagesContext,
  slug: string,
): Promise<{ author: AuthorProfile | null; posts: Article[] }> {
  const cleanSlug = authorSlug(slug);
  let profile: AuthorProfile | null = null;

  try {
    const { data } = await studyRead<AuthorProfile[]>(context.env, "authors", {
      select: "id,slug,name,role,bio,avatar_url,website_url",
      slug: `eq.${cleanSlug}`,
      limit: "1",
    });
    profile = data[0] ?? null;
  } catch {
    profile = null;
  }

  let defaultAuthorName = DEFAULT_ARTICLE_AUTHOR;
  try {
    const { data } = await studyRead<Array<{ default_author?: string }>>(context.env, "site_settings", {
      select: "default_author",
      id: "eq.1",
      limit: "1",
    });
    defaultAuthorName = data[0]?.default_author?.trim() || DEFAULT_ARTICLE_AUTHOR;
  } catch {
    defaultAuthorName = DEFAULT_ARTICLE_AUTHOR;
  }

  const filters = publicationFilters();
  let rawPosts: Article[] = [];
  for (const select of [
    `${CARD_COLUMNS},author,${AUTHOR_EMBED}`,
    `${CARD_COLUMNS},author`,
    CARD_COLUMNS,
  ]) {
    try {
      const { data } = await studyRead<Article[]>(context.env, "posts", {
        ...filters,
        select,
        order: "publish_date.desc,id.asc",
        limit: "100",
      });
      rawPosts = data;
      break;
    } catch (error) {
      if (!isMissingSchemaMessage(error) || select === CARD_COLUMNS) {
        throw error;
      }
    }
  }

  const posts = rawPosts.filter((post) => {
    if (post.author_profile?.slug) {
      return post.author_profile.slug === cleanSlug;
    }
    if (post.author_id) {
      return Boolean(profile?.id && post.author_id === profile.id);
    }
    return authorSlug(post.author?.trim() || defaultAuthorName) === cleanSlug;
  });

  if (!profile && posts.length > 0) {
    const matchedName = posts.find((p) => p.author?.trim())?.author?.trim() || defaultAuthorName;
    profile = {
      slug: cleanSlug,
      name: matchedName,
      role: cleanSlug === authorSlug(defaultAuthorName) ? "Editorial & Engineering Team" : "Contributor",
      bio: DEFAULT_ARTICLE_AUTHOR_BIO,
    };
  } else if (!profile && cleanSlug === authorSlug(defaultAuthorName)) {
    profile = {
      slug: cleanSlug,
      name: defaultAuthorName,
      role: "Editorial & Engineering Team",
      bio: DEFAULT_ARTICLE_AUTHOR_BIO,
    };
  }

  return { author: profile, posts };
}