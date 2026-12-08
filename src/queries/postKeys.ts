export const featuredPostsKey = ["featured-posts"] as const;
export const latestPostsKey = ["latest-posts-home"] as const;
export const homeTrendingKey = ["trending-posts-home"] as const;
export const recentSidebarPostsKey = ["recent-posts-sidebar"] as const;
export const trendingSidebarPostsKey = ["trending-posts-sidebar"] as const;
export const postKey = (slug: string) => ["post", slug] as const;
export const relatedPostsKey = (category?: string, id?: string) => ["related-posts", category, id] as const;
export const publishedPostsKey = (category: string | null, tag: string | null, search: string | null) =>
  ["published-posts-infinite", category, tag, search] as const;
